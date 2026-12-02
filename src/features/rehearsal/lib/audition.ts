import type { CellEvent, Grid, Note, Rhythm, Rule, Voice } from '../../../shared/types';
import { regionAt } from '../../../shared/grid';
import { EVENTS_PER_VOICE, noteFor } from '../../mapping';
import { evolve } from '../../grid';

export interface BeatAudit {
  /** 本拍真实发出的音（与实时演奏同一过滤：静音 → 每声部前八 → 门控）。 */
  notes: Note[];
  /** 发生但当拍听不到的变化。 */
  silent: { index: number; kind: 'birth' | 'death'; region: number; reason: 'gate' | 'mute' | 'cap' }[];
  /** 每声部发生的全部变化数。 */
  totals: number[];
  /** 被截音上限吞掉的数量（含门控关闭前已被截掉的变化）。 */
  capped: number;
}

/**
 * 用与实时演奏完全相同的顺序过滤一拍：静音 → 每声部前八个 → 节奏门控。
 * 实时链路是先 mapEvents（每声部前八）再 gateNotes（门控），这里保持同序，
 * 排练确定性、候选试听与真实演化才会对“哪些音听得到”给出一致答案。
 */
export function auditBeat(
  events: CellEvent[],
  voices: Voice[],
  rhythm: Rhythm,
  generation: number,
  size: number,
): BeatAudit {
  const step = generation % 16;
  const counts = [0, 0, 0, 0];
  const totals = [0, 0, 0, 0];
  const notes: Note[] = [];
  const silent: BeatAudit['silent'] = [];
  let capped = 0;
  for (const event of events) {
    const region = regionAt(event.x, event.y, size);
    const voice = voices[region];
    totals[region]++;
    if (voice.muted) { silent.push({ index: event.index, kind: event.kind, region, reason: 'mute' }); continue; }
    // 与实时演奏一致：先按每声部前八个截音，再看节奏门控。
    if (counts[region] >= EVENTS_PER_VOICE) {
      silent.push({ index: event.index, kind: event.kind, region, reason: 'cap' });
      capped++;
      continue;
    }
    counts[region]++;
    if (!rhythm.gates[region][step]) { silent.push({ index: event.index, kind: event.kind, region, reason: 'gate' }); continue; }
    notes.push(noteFor(event.index, event.kind, voice, size));
  }
  return { notes, silent, totals, capped };
}

export interface AuditionResult {
  generations: { generation: number; input: Grid; output: Grid; notes: Note[]; capped: number }[];
  /** 与规则/声部/节奏一致的真实演化。 */
  ok: boolean;
}

/** 取出一份完整初态，按其真实演化生成逐代可试听的音。 */
export function auditionSeed(seed: Grid, size: number, rule: Rule, voices: Voice[], rhythm: Rhythm, horizon: number): AuditionResult {
  let grid = [...seed];
  const generations: AuditionResult['generations'] = [];
  for (let generation = 0; generation < horizon; generation++) {
    const output = evolve(grid, size, rule);
    const audit = auditBeat(output.events, voices, rhythm, generation, size);
    generations.push({ generation, input: [...grid], output: [...output.grid], notes: audit.notes, capped: audit.capped });
    grid = output.grid;
  }
  return { generations, ok: true };
}
