import type { Grid, Rhythm, Rule, Voice } from '../../../shared/types';
import { regionAt } from '../../../shared/grid';
import { EVENTS_PER_VOICE, noteFor } from '../../mapping';
import { evolve } from '../../grid';
import type {
  BeatNote, CandidateSeed, GenerationCertainty, GroupConstraint, Possibility,
  SeedAlternative, SeedState, SilentEvent, VoiceBeat,
} from '../model/types';
import { formatSeedHash } from './seed';
import { collectWorlds } from './worlds';

export interface AnalyzeOptions {
  rule: Rule;
  voices: Voice[];
  rhythm: Rhythm;
  horizon: number;
  /** 最多穷举的世界数；超过即转为抽样。 */
  maxWorlds?: number;
  /** 非穷举时最多覆盖的完整初态数。 */
  sampleCap?: number;
}

export interface AnalyzeResult {
  possibility: Possibility;
  seeds: Grid[];
}

function eventKey(index: number, kind: 'birth' | 'death'): number {
  return (index << 1) | (kind === 'birth' ? 1 : 0);
}

function keyIndex(key: number): number { return key >> 1; }
function keyKind(key: number): 'birth' | 'death' { return key & 1 ? 'birth' : 'death'; }

interface BeatAccumulator {
  heard: Map<number, number>;
  silent: Map<number, { count: number; region: number; reason: SilentEvent['reason'] }>;
}

/**
 * 在所有已覆盖的完整初态上联合演化。每份初态独立推进，
 * 绝不把不同初态的取值拼成一拍，避免两条互斥分支拼出不存在的和弦。
 */
export function analyze(
  currentInitial: readonly SeedState[],
  constraints: readonly GroupConstraint[],
  size: number,
  options: AnalyzeOptions,
): AnalyzeResult {
  const { rule, voices, rhythm, horizon } = options;
  const worlds = collectWorlds(currentInitial, constraints, {
    maxWorlds: options.maxWorlds ?? 1024,
    samples: options.sampleCap ?? 96,
  });
  const worldCount = worlds.seeds.length;
  const exhaustive = worlds.exhaustive;
  const unknownCount = worlds.unknownCount;

  const stateCount = new Map<string, number>();
  const accumulators: BeatAccumulator[][] = [];
  for (let generation = 0; generation <= horizon; generation++) {
    accumulators.push(Array.from({ length: 4 }, () => ({ heard: new Map(), silent: new Map() })));
  }

  let clippedBirths = 0;
  for (const seed of worlds.seeds) {
    let grid: Grid = [...seed];
    for (let generation = 0; generation <= horizon; generation++) {
      for (let i = 0; i < grid.length; i++) {
        const prefix = `${generation}:${i}:`;
        stateCount.set(prefix + (grid[i] === 1 ? 1 : 0), (stateCount.get(prefix + (grid[i] === 1 ? 1 : 0)) ?? 0) + 1);
      }
      if (generation === horizon) break;
      const output = evolve(grid, size, rule);
      const step = generation % 16;
      const counts = [0, 0, 0, 0];
      for (const event of output.events) {
        const region = regionAt(event.x, event.y, size);
        const voice = voices[region];
        const key = eventKey(event.index, event.kind);
        const accumulator = accumulators[generation][region];
        if (voice.muted) {
          const record = accumulator.silent.get(key) ?? { count: 0, region, reason: 'mute' as const };
          record.count++;
          accumulator.silent.set(key, record);
        } else if (counts[region] >= EVENTS_PER_VOICE) {
          // 与实时演奏一致：先截音，再看节奏门控。
          const record = accumulator.silent.get(key) ?? { count: 0, region, reason: 'cap' as const };
          record.count++;
          accumulator.silent.set(key, record);
        } else {
          counts[region]++;
          if (!rhythm.gates[region][step]) {
            const record = accumulator.silent.get(key) ?? { count: 0, region, reason: 'gate' as const };
            record.count++;
            accumulator.silent.set(key, record);
          } else {
            accumulator.heard.set(key, (accumulator.heard.get(key) ?? 0) + 1);
          }
        }
      }
      grid = output.grid;
    }
  }

  const generations: GenerationCertainty[] = [];
  for (let generation = 0; generation <= horizon; generation++) {
    const states: SeedState[] = Array(size * size).fill(-1);
    let determined = 0;
    for (let i = 0; i < states.length; i++) {
      if (worldCount === 0) { states[i] = -1; continue; }
      if (exhaustive) {
        // 全部世界一致才确定；第 0 代因此也会包含组约束闭包推出的格。
        const alive = stateCount.get(`${generation}:${i}:1`) ?? 0;
        const empty = stateCount.get(`${generation}:${i}:0`) ?? 0;
        if (alive === worldCount) { states[i] = 1; determined++; }
        else if (empty === worldCount) { states[i] = 0; determined++; }
        continue;
      }
      // 抽样覆盖只显示条件本身已决定的格，不根据样本外推。
      if (generation === 0) {
        const condition = currentInitial[i];
        if (condition === 1 || condition === 0) { states[i] = condition; determined++; }
      }
    }
    let birthsCertain = 0, deathsCertain = 0, birthsPossible = 0, deathsPossible = 0;
    if (generation < horizon) {
      for (let region = 0; region < 4; region++) {
        const accumulator = accumulators[generation][region];
        const keys = new Set<number>([...accumulator.heard.keys(), ...accumulator.silent.keys()]);
        for (const key of keys) {
          const kind = keyKind(key);
          const heard = accumulator.heard.get(key) ?? 0;
          const silent = accumulator.silent.get(key);
          const total = heard + (silent?.count ?? 0);
          const universal = exhaustive && total >= worldCount;
          const audible = exhaustive && heard >= worldCount;
          if (kind === 'birth') {
            if (universal) { if (audible) birthsCertain++; else birthsPossible++; }
            else if (heard > 0) birthsPossible++;
          } else {
            if (universal) { if (audible) deathsCertain++; else deathsPossible++; }
            else if (heard > 0) deathsPossible++;
          }
        }
      }
    }
    generations.push({
      generation, states, determined, unknown: states.length - determined, covered: exhaustive,
      birthsCertain, deathsCertain, birthsPossible, deathsPossible,
    });
  }

  const beats: VoiceBeat[] = [];
  for (let generation = 0; generation < horizon; generation++) {
    const step = generation % 16;
    for (let region = 0; region < 4; region++) {
      const accumulator = accumulators[generation][region];
      const must: BeatNote[] = [];
      const may: BeatNote[] = [];
      const risky: BeatNote[] = [];
      const silent: SilentEvent[] = [];
      for (const [key, heard] of accumulator.heard) {
        const index = keyIndex(key);
        const kind = keyKind(key);
        const note = noteFor(index, kind, voices[region], size);
        if (!exhaustive) {
          // 抽样覆盖不能宣称必发，也不能宣称某变化一定听不到。
          may.push({ index, kind, note, worlds: heard });
          continue;
        }
        const muted = accumulator.silent.get(key);
        const total = heard + (muted?.count ?? 0);
        if (total >= worldCount) {
          if (heard >= worldCount) must.push({ index, kind, note, worlds: heard });
          else if (heard > 0) risky.push({ index, kind, note, worlds: heard });
          else silent.push({ index, kind, note, reason: muted!.reason, worlds: muted!.count });
        } else if (heard > 0) {
          may.push({ index, kind, note, worlds: heard });
        }
      }
      if (exhaustive) {
        // 一旦某变化在每份初态中都发生、却总被截掉，也必须标成“确定但听不到”。
        for (const [key, record] of accumulator.silent) {
          if (record.count < worldCount || accumulator.heard.has(key)) continue;
          silent.push({ index: keyIndex(key), kind: keyKind(key), note: noteFor(keyIndex(key), keyKind(key), voices[region], size), reason: record.reason, worlds: record.count });
        }
      }
      if (worldCount > 0) beats.push({
        generation, step, region,
        gateOpen: rhythm.gates[region][step],
        muted: voices[region].muted,
        must, may, risky, silent,
      });
    }
  }

  // 截音提示只统计“确定出生却完全听不到”的情况；部分世界被吞不算确定性缺失。
  clippedBirths = beats.reduce(
    (sum, beat) => sum + beat.silent.filter(entry => entry.kind === 'birth' && (entry.reason === 'cap' || entry.reason === 'gate')).length,
    0,
  );

  const alternatives: SeedAlternative[] = [];
  if (exhaustive && worldCount > 1) {
    const base = worlds.seeds[0];
    const aliveSample = new Map<number, Grid>();
    const emptySample = new Map<number, Grid>();
    for (const seed of worlds.seeds) {
      for (let i = 0; i < seed.length; i++) {
        if (seed[i] === 1 && !aliveSample.has(i)) aliveSample.set(i, seed);
        if (seed[i] === 0 && !emptySample.has(i)) emptySample.set(i, seed);
      }
    }
    for (let i = 0; i < base.length; i++) {
      const alive = aliveSample.get(i);
      const empty = emptySample.get(i);
      if (alive && empty) alternatives.push({ index: i, alive, empty });
    }
  }

  const candidates: CandidateSeed[] = [];
  const first = worlds.seeds[0];
  const seen = new Set<string>();
  const addCandidate = (seed: Grid, complete: boolean) => {
    const hash = formatSeedHash(seed);
    if (seen.has(hash)) return;
    seen.add(hash);
    const differing = first ? seed.reduce((sum, value, index) => sum + (value !== first[index] ? 1 : 0), 0) : 0;
    candidates.push({
      id: hash,
      label: candidates.length === 0 ? '解释 A' : `解释 ${candidates.length + 1}`,
      seed, differing, hash, complete,
    });
  };
  for (const seed of worlds.seeds.slice(0, 4)) addCandidate(seed, true);
  for (const alternative of alternatives) {
    if (candidates.length >= 6) break;
    addCandidate(alternative.alive, true);
    if (candidates.length >= 6) break;
    addCandidate(alternative.empty, true);
  }
  const conflict = worldCount === 0 ? (worlds.reason || '条件互斥：没有任何初态同时满足全部约束。') : '';
  const note = exhaustive
    ? worldCount > 0
      ? `已穷举 ${worldCount} 份合法初态，在 ${horizon} 拍内逐份求同。`
      : conflict
    : worlds.reason;

  const initialDetermined: SeedState[] = currentInitial.map(value => (value === 1 ? 1 : value === 0 ? 0 : -1));

  return {
    seeds: worlds.seeds,
    possibility: {
      horizon,
      worldCount: exhaustive ? worldCount : null,
      coveredWorlds: worldCount,
      exhaustive,
      uncoveredReason: exhaustive ? '' : worlds.reason,
      conditionKey: currentInitial.join(',') + '#' + constraints.map(value => `${value.kind}:${value.cells.join('.')}:${value.count}`).join('|'),
      unknownCount,
      note,
      initialDetermined,
      generations,
      beats,
      candidates,
      alternatives,
      clippedBirths,
      conflict,
      episode: null,
    },
  };
}
