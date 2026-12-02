import type { GroupConstraint, SeedState } from '../model/types';

/** 格坐标的可读写法，供条件说明共用。 */
export function cellName(index: number, size: number): string {
  return `(${index % size}, ${Math.floor(index / size)})`;
}

/** 一组格恰好 k 活；已活数达到 k 时其余必空，未知数只够 k 时其余必活。 */
function tightenExact(
  states: SeedState[],
  cells: number[],
  count: number,
): string {
  const target = Math.max(0, Math.min(cells.length, Math.trunc(count)));
  let alive = 0;
  const unknown: number[] = [];
  for (const index of cells) {
    if (states[index] === 1) alive++;
    else if (states[index] === -1) unknown.push(index);
  }
  if (alive > target) return `组内已确定 ${alive} 格存活，超过上限 ${target}`;
  if (alive + unknown.length < target) return `组内只剩 ${alive + unknown.length} 格可活，达不到 ${target}`;
  if (alive === target) {
    for (const index of unknown) states[index] = 0;
  } else if (alive + unknown.length === target) {
    for (const index of unknown) states[index] = 1;
  }
  return '';
}

/**
 * 用联合约束做可靠收窄。只写入被约束逻辑蕴含的值；
 * 不同分支的可能性留给完整世界枚举，不在此拼合。
 */
export function closeConditions(
  initial: readonly SeedState[],
  constraints: readonly GroupConstraint[],
  size: number,
): { states: SeedState[]; conflict: string } {
  const states: SeedState[] = initial.map(value => (value === 1 ? 1 : value === 0 ? 0 : -1));
  let conflict = '';
  for (let pass = 0; pass <= states.length + constraints.length + 1; pass++) {
    let changed = false;
    for (const constraint of constraints) {
      if (!constraint || !Array.isArray(constraint.cells)) continue;
      const cells = [...new Set(constraint.cells)].filter(index => Number.isInteger(index) && index >= 0 && index < states.length);
      if (constraint.kind === 'twin') {
        if (cells.length !== 2) { conflict = '同态约束必须恰好选择两格'; break; }
        const [a, b] = cells;
        const va = states[a];
        const vb = states[b];
        if (va !== -1 && vb !== -1) {
          if (va !== vb) {
            conflict = `同态约束要求 ${cellName(a, size)} 与 ${cellName(b, size)} 相同，但两格已确定相反`;
            break;
          }
        } else if (va !== -1) {
          states[b] = va; changed = true;
        } else if (vb !== -1) {
          states[a] = vb; changed = true;
        }
        continue;
      }
      if (cells.length === 0) { conflict = '存活数约束至少要包含一格'; break; }
      const unknownBefore = new Set(cells.filter(index => states[index] === -1));
      const message = tightenExact(states, cells, constraint.count);
      if (message) { conflict = message; break; }
      if (cells.some(index => states[index] !== -1 && unknownBefore.has(index))) changed = true;
    }
    if (conflict || !changed) break;
  }
  return { states, conflict };
}

/** 检查一份完整初态是否属于原始排练集合。 */
export function satisfies(
  initial: readonly SeedState[],
  constraints: readonly GroupConstraint[],
  seed: readonly number[],
  size: number,
): string {
  if (seed.length !== initial.length) return `初态应为 ${initial.length} 格`;
  for (let i = 0; i < initial.length; i++) {
    if (seed[i] !== 0 && seed[i] !== 1) return `第 ${i} 格不是完整取值（0/1）`;
    if (initial[i] !== -1 && initial[i] !== seed[i]) {
      return `${cellName(i, size)} 应为${initial[i] === 1 ? '必活' : '必空'}，选中初态不符`;
    }
  }
  for (const constraint of constraints) {
    const cells = [...new Set(constraint.cells)];
    if (constraint.kind === 'exact') {
      const target = Math.max(0, Math.min(cells.length, Math.trunc(constraint.count)));
      let alive = 0;
      for (const cell of cells) alive += seed[cell] === 1 ? 1 : 0;
      if (alive !== target) return `某组 ${cells.length} 格应恰有 ${target} 格存活，实际 ${alive} 格`;
    } else if (constraint.kind === 'twin') {
      const [a, b] = cells;
      if (a === undefined || b === undefined || seed[a] !== seed[b]) return '同态约束的两格在选中初态中相反';
    }
  }
  return '';
}

/** 两格同态约束的可读描述。 */
export function describeConstraint(constraint: GroupConstraint, size: number): string {
  const cells = [...new Set(constraint.cells)];
  if (constraint.kind === 'twin') {
    const [a, b] = cells;
    return `同态 ${cellName(a, size)} ↔ ${cellName(b, size)}`;
  }
  const target = Math.max(0, Math.min(cells.length, Math.trunc(constraint.count)));
  return `恰 ${target} 活 / ${cells.length} 格`;
}

/** 一组格是否仍可能同时取到约束允许的取值区间。 */
export function constraintFeasible(
  states: readonly SeedState[],
  constraint: GroupConstraint,
): boolean {
  const cells = [...new Set(constraint.cells)];
  if (constraint.kind === 'twin') {
    if (cells.length !== 2) return false;
    const [a, b] = cells;
    return states[a] === -1 || states[b] === -1 || states[a] === states[b];
  }
  const target = Math.max(0, Math.min(cells.length, Math.trunc(constraint.count)));
  let alive = 0;
  let unknown = 0;
  for (const index of cells) {
    if (states[index] === 1) alive++;
    else if (states[index] === -1) unknown++;
  }
  return alive <= target && alive + unknown >= target;
}
