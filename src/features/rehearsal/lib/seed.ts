import type { Grid } from '../../../shared/types';
import { gridHash } from '../../../shared/grid';

/** 完整初态的短指纹，用于显示与重放核对。 */
export function formatSeedHash(seed: Grid): string {
  return gridHash(seed);
}

/** 初态与条件的中文摘要。 */
export function seedSummary(seed: Grid, size: number): string {
  let alive = 0;
  for (const value of seed) alive += value === 1 ? 1 : 0;
  return `${size}×${size} · ${alive} 格存活 · #${gridHash(seed)}`;
}
