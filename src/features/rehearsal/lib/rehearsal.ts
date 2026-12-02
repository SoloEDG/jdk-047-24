import type { Grid, Rule, Voice, Rhythm } from '../../../shared/types';
import { gridHash } from '../../../shared/grid';
import { evolve } from '../../grid';
import type { GroupConstraint, Rehearsal, SeedState } from '../model/types';
import { satisfies } from './conditions';

export interface VerifyFrame {
  generation?: number;
  input: Grid;
  outputHash: string;
}

/** 用规则推进 horizon 代。 */
export function trajectory(seed: Grid, size: number, rule: Rule, horizon: number): Grid[] {
  const frames: Grid[] = [[...seed]];
  let grid = [...seed];
  for (let generation = 0; generation < horizon; generation++) {
    grid = evolve(grid, size, rule).grid;
    frames.push(grid);
  }
  return frames;
}

/**
 * 重放核实：完整初态是否属于原始排练集合，且能否从它复现
 * 录制里每一帧的输出。失败时给出具体原因。
 */
export function verifyRehearsal(
  seed: Grid,
  size: number,
  originSeed: readonly SeedState[],
  constraints: readonly GroupConstraint[],
  rule: Rule,
  frames: VerifyFrame[],
): { ok: true } | { ok: false; reason: string } {
  const mismatch = satisfies(originSeed, constraints, seed, size);
  if (mismatch) return { ok: false, reason: `初态不属于原排练集合：${mismatch}` };
  if (seed.some(value => value !== 0 && value !== 1)) {
    return { ok: false, reason: '初态仍含未知格，不是完整解释' };
  }
  let grid = [...seed];
  for (const frame of frames) {
    if (frame.input.length && gridHash(frame.input) !== gridHash(grid)) {
      return { ok: false, reason: `第 ${frame.generation ?? 0} 帧输入与排练演化不一致` };
    }
    const output = evolve(grid, size, rule);
    if (gridHash(output.grid) !== frame.outputHash) {
      return { ok: false, reason: `第 ${frame.generation ?? 0} 帧输出校验失败` };
    }
    grid = output.grid;
  }
  return { ok: true };
}

/** 锁定后冻结当前条件，作为将来重放的成员关系依据。 */
export function lockRehearsal(rehearsal: Rehearsal): Rehearsal {
  return {
    ...rehearsal,
    phase: 'locked',
    // 已有 origin 时沿用它：揭示收窄的是当前条件，原始条件仍是重放成员关系的依据。
    origin: rehearsal.origin ?? {
      size: rehearsal.size,
      initial: [...rehearsal.initial],
      constraints: structuredClone(rehearsal.constraints),
      horizon: rehearsal.horizon,
      lock: structuredClone(rehearsal.lock),
    },
  };
}

/** 检查工作区与排练锁是否仍同一规则/声部/节奏。 */
export function lockMatches(lock: { rule: Rule; voices: Voice[]; rhythm: Rhythm }, document: { rule: Rule; voices: Voice[]; rhythm: Rhythm }): string {
  if (JSON.stringify(lock.rule) !== JSON.stringify(document.rule)) return '规则已被修改，不再与排练锁定一致';
  if (JSON.stringify(lock.voices) !== JSON.stringify(document.voices)) return '声部映射已被修改，不再与排练锁定一致';
  if (JSON.stringify(lock.rhythm) !== JSON.stringify(document.rhythm)) return '节奏编排已被修改，不再与排练锁定一致';
  return '';
}
