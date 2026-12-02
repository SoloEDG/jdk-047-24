import type { Grid, Performance, PerformanceRehearsal } from '../../../shared/types';
import type { GroupConstraint, Rehearsal, SeedState } from '../model/types';
import { cellName, closeConditions, satisfies } from './conditions';
import { collectWorlds } from './worlds';
import { auditionSeed } from './audition';

/** 重放的成员关系结论；失败时给出原因，供界面提示。 */
export type Membership =
  | { ok: true; reason: '' }
  | { ok: false; reason: string };

/**
 * 用原始排练条件核实一份演出里的选中初态。
 * 兼容旧版演出：演出没有排练信息时视为不属于任何排练集合。
 */
export function verifyMembership(take: Performance): Membership {
  if (!take.rehearsal) return { ok: false, reason: '演出未附带排练条件，无法核实属于哪一组排练' };
  const snapshot: PerformanceRehearsal = take.rehearsal;
  const size = take.size;
  const constraintCheck = satisfies(
    snapshot.originInitial as SeedState[],
    snapshot.constraints as GroupConstraint[],
    snapshot.seed,
    size,
  );
  if (constraintCheck) return { ok: false, reason: `初态不属于原始排练集合：${constraintCheck}` };
  const closed = closeConditions(snapshot.originInitial as SeedState[], snapshot.constraints as GroupConstraint[], size);
  if (closed.conflict) return { ok: false, reason: `原始排练条件自身互斥：${closed.conflict}` };
  // 初态与录制第一帧必须一致。
  const first = take.frames[0];
  if (first && first.input.length && first.input.some((value, index) => value !== snapshot.seed[index])) {
    return { ok: false, reason: '录制第一帧不是所保存的选中初态' };
  }
  return { ok: true, reason: '' };
}

/** 给出一份演出的排练摘要：原始未知格、约束、选中初态指纹。 */
export function rehearsalDigest(take: Performance): string {
  const snapshot = take.rehearsal;
  if (!snapshot) return '无排练条件';
  const unknown = snapshot.originInitial.filter(value => value === -1).length;
  const seedHash = hashSeed(snapshot.seed);
  return `${unknown} 个原始未知格 · ${snapshot.constraints.length} 条组约束 · 选中 #${seedHash}`;
}

function hashSeed(seed: Grid): string {
  let hash = 2166136261;
  for (const value of seed) {
    hash ^= value;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** 用选中初态生成排练的确定性快照，供试听或核对。 */
export function seedFromRehearsal(rehearsal: Rehearsal, seed: Grid, horizon: number) {
  return auditionSeed(seed, rehearsal.size, rehearsal.lock.rule, rehearsal.lock.voices, rehearsal.lock.rhythm, horizon);
}

/** 枚举排练中全部完整初态的便捷入口。 */
export function worldSummary(rehearsal: Rehearsal) {
  return collectWorlds(rehearsal.initial, rehearsal.constraints, { maxWorlds: 1024, samples: 96 });
}

export { cellName };
