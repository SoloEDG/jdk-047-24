import { useRef, useState } from 'react';
import type { BandDocument } from '../../shared/types';
import { cellName, closeConditions } from './lib/conditions';
import { analyze } from './lib/analyze';
import { lockRehearsal } from './lib/rehearsal';
import type {
  CandidateSeed, DeterminismEpisode, GroupConstraint, Possibility, Rehearsal,
  RevealEpisode, SeedState, VoiceBeat,
} from './model/types';

export type RehearsalTool = 'alive' | 'empty' | 'unknown' | 'select' | 'reveal-alive' | 'reveal-empty';

export interface RehearsalView {
  rehearsal: Rehearsal | null;
  possibility: Possibility | null;
  selected: CandidateSeed | null;
  inspect: number;
  /** 检查模式下选中的格；-1 表示未选。 */
  inspectCell: number;
  tool: RehearsalTool;
  selection: number[];
  /** 组约束里“恰几格存活”的待加入数值。 */
  exactCount: number;
  episodes: DeterminismEpisode[];
  reveal: RevealEpisode | null;
  status: string;
  conflict: string;
}

const initialView: RehearsalView = {
  rehearsal: null, possibility: null, selected: null, inspect: 0, inspectCell: -1,
  tool: 'alive', selection: [], exactCount: 1, episodes: [], reveal: null, status: '', conflict: '',
};

function makeRehearsal(document: BandDocument, mode: 'current' | 'unknown'): Rehearsal {
  const size = document.size;
  const initial: SeedState[] = mode === 'unknown'
    ? Array<SeedState>(size * size).fill(-1)
    : document.seed.map(value => (value === 1 ? 1 : 0));
  return {
    id: crypto.randomUUID(),
    created: new Date().toISOString(),
    size,
    phase: 'draft',
    horizon: 8,
    lock: structuredClone({ rule: document.rule, voices: document.voices, rhythm: document.rhythm }),
    initial,
    constraints: [],
    reveals: [],
    origin: null,
  };
}

export function useRehearsal() {
  const [view, setView] = useState<RehearsalView>(initialView);
  const current = useRef(view);
  current.current = view;

  function store(next: RehearsalView) {
    current.current = next;
    setView(next);
  }

  function open(document: BandDocument, mode: 'current' | 'unknown') {
    const rehearsal = makeRehearsal(document, mode);
    store({ ...initialView, rehearsal, status: mode === 'unknown' ? '已打开只含未知格的排练；用画笔落下必活或必空，或先写组约束。' : '已从当前图案打开排练；可把空/活格改为未知，再写组约束。' });
  }

  function closeRehearsal() {
    store({ ...initialView });
  }

  function setTool(tool: RehearsalTool) {
    const rehearsal = current.current.rehearsal;
    if (!rehearsal) return;
    const inspect = tool === 'reveal-alive' || tool === 'reveal-empty' ? 0 : current.current.inspect;
    store({ ...current.current, tool, inspect, inspectCell: -1, status: '' });
  }

  function setHorizon(horizon: number) {
    const rehearsal = current.current.rehearsal;
    if (!rehearsal || rehearsal.phase === 'locked') return;
    const value = Math.max(1, Math.min(32, Math.trunc(horizon) || 1));
    store({ ...current.current, rehearsal: { ...rehearsal, horizon: value } });
  }

  function paintLine(from: number, to: number, value: SeedState) {
    const rehearsal = current.current.rehearsal;
    if (!rehearsal || rehearsal.phase === 'locked') return;
    const next = [...rehearsal.initial];
    const size = rehearsal.size;
    let x = from % size;
    let y = Math.floor(from / size);
    const tx = to % size;
    const ty = Math.floor(to / size);
    const dx = Math.abs(tx - x);
    const dy = -Math.abs(ty - y);
    const sx = x < tx ? 1 : -1;
    const sy = y < ty ? 1 : -1;
    let error = dx + dy;
    for (;;) {
      next[y * size + x] = value;
      if (x === tx && y === ty) break;
      const twice = 2 * error;
      if (twice >= dy) { error += dy; x += sx; }
      if (twice <= dx) { error += dx; y += sy; }
    }
    store({
      ...current.current,
      rehearsal: { ...rehearsal, initial: next, origin: null, reveals: [] },
      possibility: null, selected: null, episodes: [], reveal: null, conflict: '',
    });
  }

  function toggleCell(index: number, tool?: RehearsalTool) {
    const viewNow = current.current;
    const rehearsal = viewNow.rehearsal;
    if (!rehearsal) return;
    const active = tool ?? viewNow.tool;
    if (active === 'select') {
      if (rehearsal.phase === 'locked') {
        store({ ...viewNow, inspectCell: viewNow.inspectCell === index ? -1 : index, inspect: 0 });
        return;
      }
      const exists = viewNow.selection.includes(index);
      const selection = exists ? viewNow.selection.filter(value => value !== index) : [...viewNow.selection, index].slice(0, 16);
      store({ ...viewNow, selection, exactCount: Math.min(viewNow.exactCount, Math.max(selection.length, 1)) });
      return;
    }
    if (active === 'reveal-alive' || active === 'reveal-empty') {
      reveal(index, active === 'reveal-alive' ? 1 : 0);
    }
  }

  function reveal(index: number, value: 0 | 1) {
    const viewNow = current.current;
    const rehearsal = viewNow.rehearsal;
    if (!rehearsal) return;
    if (rehearsal.phase !== 'locked') {
      store({ ...viewNow, status: '请先锁定排练，再逐格揭示未知。' });
      return;
    }
    if (rehearsal.initial[index] !== -1) {
      if (rehearsal.initial[index] === value) {
        store({ ...viewNow, status: '该格已确定为相同取值。' });
      } else {
        store({ ...viewNow, conflict: `${cellName(index, rehearsal.size)} 已被条件确定，与揭示相反；已保留原排练。`, status: '' });
      }
      return;
    }
    const before = viewNow.possibility?.initialDetermined ?? rehearsal.initial;
    const candidateInitial = [...rehearsal.initial];
    candidateInitial[index] = value;
    const closed = closeConditions(candidateInitial, rehearsal.constraints, rehearsal.size);
    if (closed.conflict) {
      store({ ...viewNow, conflict: `揭示 ${cellName(index, rehearsal.size)} 为${value === 1 ? '必活' : '必空'} 与现有条件不相容：${closed.conflict}。已保留原排练。`, status: '' });
      return;
    }
    const result = analyze(closed.states, rehearsal.constraints, rehearsal.size, {
      rule: rehearsal.lock.rule, voices: rehearsal.lock.voices, rhythm: rehearsal.lock.rhythm,
      horizon: rehearsal.horizon, maxWorlds: 512, sampleCap: 96,
    });
    if (result.possibility.worldCount === 0) {
      store({ ...viewNow, conflict: `揭示 ${cellName(index, rehearsal.size)} 为${value === 1 ? '必活' : '必空'} 后没有任何合法初态；已保留原排练。`, status: '' });
      return;
    }
    const changed: RevealEpisode['also'] = [];
    const episodes: DeterminismEpisode[] = [];
    const previous = before.map(cell => (cell === 0 || cell === 1 ? cell : -1));
    const after = result.possibility.initialDetermined;
    for (let i = 0; i < after.length; i++) {
      const state = after[i];
      if ((state === 0 || state === 1) && previous[i] === -1) {
        episodes.push({ index: i, generation: 0, state });
        changed.push({ index: i, value: state });
      }
    }
    const selected = result.possibility.candidates.find(candidate => candidate.hash === viewNow.selected?.hash)
      ?? result.possibility.candidates[0]
      ?? null;
    store({
      ...viewNow,
      rehearsal: { ...rehearsal, initial: candidateInitial, reveals: [...rehearsal.reveals, { index, value }] },
      possibility: result.possibility,
      selected,
      inspect: 0,
      episodes,
      reveal: { index, value, also: changed.filter(entry => entry.index !== index), conflict: '' },
      conflict: '',
      status: result.possibility.exhaustive
        ? `揭示已同步收窄：${changed.length} 格确定，覆盖 ${result.possibility.coveredWorlds} 份初态。`
        : `揭示已收窄条件，但仍有未覆盖部分：${result.possibility.uncoveredReason}`,
    });
  }

  function lock(document: BandDocument) {
    const viewNow = current.current;
    const rehearsal = viewNow.rehearsal;
    if (!rehearsal) return;
    const locked = lockRehearsal({
      ...rehearsal,
      // 锁定的是用户当前写下的条件（未被闭包改写），即原始未知条件。
      lock: structuredClone({ rule: document.rule, voices: document.voices, rhythm: document.rhythm }),
    });
    const closed = closeConditions(locked.initial, locked.constraints, locked.size);
    if (closed.conflict) {
      store({ ...viewNow, conflict: `无法锁定：${closed.conflict}`, status: '' });
      return;
    }
    const result = analyze(closed.states, locked.constraints, locked.size, {
      rule: locked.lock.rule, voices: locked.lock.voices, rhythm: locked.lock.rhythm,
      horizon: locked.horizon, maxWorlds: 512, sampleCap: 96,
    });
    if (result.possibility.worldCount === 0) {
      store({ ...viewNow, conflict: `无法锁定：${result.possibility.conflict}`, status: '' });
      return;
    }
    const episodes: DeterminismEpisode[] = [];
    for (let i = 0; i < result.possibility.initialDetermined.length; i++) {
      const state = result.possibility.initialDetermined[i];
      if (state === 0 || state === 1) episodes.push({ index: i, generation: 0, state });
    }
    store({
      ...viewNow,
      rehearsal: locked,
      possibility: result.possibility,
      selected: result.possibility.candidates[0] ?? null,
      tool: 'reveal-alive',
      inspect: 0,
      inspectCell: -1,
      episodes,
      reveal: null,
      conflict: '',
      status: result.possibility.exhaustive
        ? `已锁定并排练：${result.possibility.coveredWorlds} 份合法初态，覆盖 ${locked.horizon} 拍。`
        : `已锁定；当前只覆盖 ${result.possibility.coveredWorlds} 份完整初态，未列出的可能仍标为未知。`,
    });
  }

  function unlock() {
    const viewNow = current.current;
    const rehearsal = viewNow.rehearsal;
    if (!rehearsal || rehearsal.phase !== 'locked') return;
    store({
      ...viewNow,
      // 保留 origin：再次锁定时仍以本次排练最初写下的未知条件为准。
      rehearsal: { ...rehearsal, phase: 'draft' },
      tool: 'alive',
      possibility: null, selected: null, inspect: 0, inspectCell: -1, episodes: [], reveal: null,
      status: '已回到草稿，可继续修改条件或约束。',
    });
  }

  function addConstraint(kind: 'exact' | 'twin', count: number): boolean {
    const viewNow = current.current;
    const rehearsal = viewNow.rehearsal;
    if (!rehearsal || rehearsal.phase === 'locked') return false;
    const cells = [...new Set(viewNow.selection)].sort((a, b) => a - b);
    if (kind === 'twin' && cells.length !== 2) {
      store({ ...viewNow, conflict: '同态约束需要恰好选中两格。' });
      return false;
    }
    if (kind === 'exact' && (cells.length === 0 || cells.length > 16)) {
      store({ ...viewNow, conflict: '恰活组需要 1–16 格未知格。' });
      return false;
    }
    const target = kind === 'twin' ? 0 : Math.max(0, Math.min(cells.length, Math.trunc(count)));
    const constraint: GroupConstraint = {
      id: crypto.randomUUID(), kind, cells, count: target,
    };
    const next = {...rehearsal, constraints: [...rehearsal.constraints, constraint]};
    const closed = closeConditions(next.initial, next.constraints, next.size);
    if (closed.conflict) {
      store({ ...viewNow, conflict: `约束与当前条件不相容：${closed.conflict}` });
      return false;
    }
    store({
      ...viewNow,
      rehearsal: { ...next, origin: null, reveals: [] },
      possibility: null, selected: null, episodes: [], reveal: null,
      selection: [], conflict: '', status: '约束已加入，确定格同步收窄。',
    });
    return true;
  }

  function removeConstraint(id: string) {
    const viewNow = current.current;
    const rehearsal = viewNow.rehearsal;
    if (!rehearsal || rehearsal.phase === 'locked') return;
    store({
      ...viewNow,
      rehearsal: { ...rehearsal, constraints: rehearsal.constraints.filter(value => value.id !== id), origin: null, reveals: [] },
      possibility: null, selected: null, episodes: [], reveal: null, conflict: '',
    });
  }

  function selectCandidate(hash: string) {
    const viewNow = current.current;
    const rehearsal = viewNow.rehearsal;
    if (!rehearsal || rehearsal.phase !== 'locked' || !viewNow.possibility) return;
    const candidate = viewNow.possibility.candidates.find(value => value.hash === hash) ?? null;
    if (!candidate) return;
    store({ ...viewNow, selected: candidate, status: `已选择 ${candidate.label}（${candidate.hash}），可试听其真实演化。` });
  }

  function inspectGeneration(generation: number) {
    const viewNow = current.current;
    if (!viewNow.rehearsal) return;
    const value = Math.max(0, Math.min(viewNow.rehearsal.horizon, Math.trunc(generation) || 0));
    store({ ...viewNow, inspect: value });
  }

  function setExactCount(count: number) {
    const max = Math.max(current.current.selection.length, 1);
    const value = Math.max(0, Math.min(max, Math.trunc(count) || 0));
    store({ ...current.current, exactCount: value });
  }

  function clearSelection() {
    store({ ...current.current, selection: [] });
  }

  function setStatus(status: string) {
    store({ ...current.current, status });
  }

  function beatAt(generation: number, region: number): VoiceBeat | null {
    const viewNow = current.current;
    if (!viewNow.possibility) return null;
    return viewNow.possibility.beats.find(beat => beat.generation === generation && beat.region === region) ?? null;
  }

  function certaintyGrid(generation: number): number[] | null {
    const viewNow = current.current;
    if (!viewNow.possibility) return null;
    return viewNow.possibility.generations[generation]?.states ?? null;
  }

  return {
    view, open, close: closeRehearsal, setTool, setHorizon, paintLine, toggleCell, reveal,
    lock, unlock, addConstraint, removeConstraint, selectCandidate, inspectGeneration, setStatus,
    setExactCount, clearSelection, beatAt, certaintyGrid,
  };
}
