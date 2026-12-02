import type { Grid } from './types';

export function emptyGrid(size: number): Grid {
  return Array<number>(size * size).fill(0);
}

/** FNV-1a；演出帧及排练初态指纹共用，确保同一初态得到同一标识。 */
export function gridHash(grid: Grid): string {
  let hash = 2166136261;
  for (const value of grid) {
    hash ^= value;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** 保留最右 32 位并混入一个新数值，用于排练指纹。 */
export function mixHash(hash: number, value: number): number {
  let next = (hash ^ (value >>> 0)) >>> 0;
  next = Math.imul(next, 16777619) >>> 0;
  return next >>> 0;
}

export function hashNumber(grid: Grid): number {
  return parseInt(gridHash(grid), 16) >>> 0;
}

export function population(grid: Grid): number {
  return grid.reduce((sum, value) => sum + value, 0);
}

export function regionAt(x: number, y: number, size: number): number {
  return (y >= size / 2 ? 2 : 0) + (x >= size / 2 ? 1 : 0);
}

/** 以给定格为中心、半径 radius 的切比雪夫邻域，边界按规则处理。 */
export function neighborhood(index: number, size: number, radius = 1, boundary: 'wrap' | 'wall' = 'wrap'): number[] {
  const x = index % size;
  const y = Math.floor(index / size);
  const out: number[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue;
      let nx = x + dx;
      let ny = y + dy;
      if (boundary === 'wrap') {
        nx = (nx + size) % size;
        ny = (ny + size) % size;
      }
      if (nx >= 0 && nx < size && ny >= 0 && ny < size) out.push(ny * size + nx);
    }
  }
  return out;
}
