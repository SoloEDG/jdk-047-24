import type { Grid, Performance, PerformanceRehearsal, Rule, Voice, Rhythm } from '../../../shared/types';
import type { GroupConstraint, SeedState } from '../model/types';

/** 把排练条件转成可随演出保存的纯数据：原始未知条件 + 最终选中的初态。 */
export function rehearsalSnapshot(
  originInitial: readonly SeedState[],
  constraints: readonly GroupConstraint[],
  horizon: number,
  rule: Rule,
  voices: Voice[],
  rhythm: Rhythm,
  seed: Grid,
  reveals: readonly { index: number; value: 0 | 1 }[],
): PerformanceRehearsal {
  return {
    originInitial: [...originInitial],
    constraints: constraints.map(constraint => ({
      id: constraint.id, kind: constraint.kind, cells: [...constraint.cells], count: constraint.count,
    })),
    horizon,
    rule: structuredClone(rule),
    voices: structuredClone(voices),
    rhythm: structuredClone(rhythm),
    seed: [...seed],
    reveals: reveals.map(reveal => ({ index: reveal.index, value: reveal.value })),
  };
}

export function attachRehearsal(take: Performance, snapshot: PerformanceRehearsal | null): Performance {
  if (!snapshot) return take;
  return { ...take, rehearsal: snapshot };
}
