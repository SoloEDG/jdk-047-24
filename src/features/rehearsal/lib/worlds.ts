import type { Grid } from '../../../shared/types';
import type { GroupConstraint, SeedState } from '../model/types';

export interface WorldSet {
  seeds: Grid[];
  /** 是否列出并验证了全部合法初态。 */
  exhaustive: boolean;
  /** 完整可行世界总数；未穷举时为 null。 */
  total: number | null;
  unknownCount: number;
  /** 未穷举时的具体原因。 */
  reason: string;
}

export interface WorldOptions {
  /** 未知格组合数不超过此值时才完整穷举。 */
  maxWorlds?: number;
  /** 未穷举时最多覆盖的样本数。 */
  samples?: number;
  /** 随机种子；同一输入重算得到同一批样本。 */
  seed?: number;
}

function makeRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function uniqueCells(constraint: GroupConstraint, length: number): number[] {
  return [...new Set(constraint.cells)].filter(index => Number.isInteger(index) && index >= 0 && index < length);
}

/**
 * 在当前分支的整组约束上传播；返回 false 表示不可行。
 * 只在被逻辑蕴含时写入，绝不把互斥分支的取值拼在一起。
 */
export function propagate(states: SeedState[], constraints: readonly GroupConstraint[]): boolean {
  for (let pass = 0; pass <= constraints.length + 1; pass++) {
    let changed = false;
    for (const constraint of constraints) {
      const cells = uniqueCells(constraint, states.length);
      if (constraint.kind === 'twin') {
        if (cells.length !== 2) return false;
        const [a, b] = cells;
        if (states[a] !== -1 && states[b] !== -1) {
          if (states[a] !== states[b]) return false;
        } else if (states[a] !== -1) { states[b] = states[a]; changed = true; }
        else if (states[b] !== -1) { states[a] = states[b]; changed = true; }
        continue;
      }
      if (cells.length === 0) return false;
      const target = Math.max(0, Math.min(cells.length, Math.trunc(constraint.count)));
      let alive = 0;
      const unknown: number[] = [];
      for (const index of cells) {
        if (states[index] === 1) alive++;
        else if (states[index] === -1) unknown.push(index);
      }
      if (alive > target || alive + unknown.length < target) return false;
      if (alive === target) {
        for (const index of unknown) { states[index] = 0; changed = true; }
      } else if (alive + unknown.length === target) {
        for (const index of unknown) { states[index] = 1; changed = true; }
      }
    }
    if (!changed) return true;
  }
  return true;
}

/**
 * 生成全部或抽样合法完整初态。每个世界都是整组约束的完整解，
 * 不会把两条互斥分支的取值拼进同一份初态。
 */
export function collectWorlds(
  initial: readonly SeedState[],
  constraints: readonly GroupConstraint[],
  options: WorldOptions = {},
): WorldSet {
  const maxWorlds = options.maxWorlds ?? 4096;
  const sampleCap = options.samples ?? 96;
  const unknown: number[] = [];
  for (let i = 0; i < initial.length; i++) if (initial[i] === -1) unknown.push(i);
  const unknownCount = unknown.length;
  const exhaustive = 2 ** unknownCount <= maxWorlds;
  const random = makeRandom(options.seed ?? 0x9e3779b9);
  const root: SeedState[] = initial.map(value => (value === 1 ? 1 : value === 0 ? 0 : -1));
  if (!propagate(root, constraints)) {
    return { seeds: [], exhaustive: true, total: 0, unknownCount, reason: '条件互斥：没有任何初态同时满足全部约束。' };
  }

  if (exhaustive) {
    const states = [...root];
    const seeds: Grid[] = [];
    for (let mask = 0; mask < 2 ** unknownCount; mask++) {
      for (let bit = 0; bit < unknownCount; bit++) {
        states[unknown[bit]] = ((mask >> bit) & 1) === 1 ? 1 : 0;
      }
      const trial = [...states] as SeedState[];
      if (propagate(trial, constraints)) seeds.push([...trial] as Grid);
    }
    return {
      seeds, exhaustive: true, total: seeds.length, unknownCount,
      reason: seeds.length
        ? `逐份校验 ${2 ** unknownCount} 种未知格组合，共 ${seeds.length} 份初态属于排练集合。`
        : '条件互斥：没有任何初态同时满足全部约束。',
    };
  }

  // 抽样：随机 DFS，每步都按整组约束传播。
  const seeds: Grid[] = [];
  const seen = new Set<string>();
  const nodeBudget = sampleCap * 900 + unknownCount * 4;
  let nodes = 0;
  let exhausted = false;

  function push(seed: Grid): void {
    const key = seed.join('');
    if (seen.has(key)) return;
    seen.add(key);
    seeds.push(seed);
  }

  function search(states: SeedState[], pending: number[]): void {
    if (seeds.length >= sampleCap || nodes > nodeBudget) return;
    nodes++;
    if (pending.length === 0) {
      push([...states] as Grid);
      return;
    }
    const pick = Math.floor(random() * pending.length);
    const cell = pending[pick];
    const rest = pending.slice();
    rest[pick] = rest[rest.length - 1];
    rest.pop();
    const order: (0 | 1)[] = random() < 0.5 ? [0, 1] : [1, 0];
    for (const value of order) {
      const next = [...states] as SeedState[];
      next[cell] = value;
      if (!propagate(next, constraints)) continue;
      search(next, rest);
      if (seeds.length >= sampleCap || nodes > nodeBudget) return;
    }
  }

  // 随机化未知格顺序，避免样本集中在固定前缀。
  const order = [...unknown];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  search(root, order);
  if (seeds.length >= sampleCap && unknownCount > 0) exhausted = true;

  const reason = nodes > nodeBudget
    ? `未知格 ${unknownCount} 个，抽样在预算内得到 ${seeds.length} 份合法初态后停止；其余可能仍未覆盖。`
    : exhausted
      ? `未知格 ${unknownCount} 个，超过 ${maxWorlds} 份的穷举上限；已抽取 ${seeds.length} 份互不相同的合法初态，未列出的部分仍可能成立。`
      : `未知格 ${unknownCount} 个，超过可穷举范围；已覆盖 ${seeds.length} 份互不相同的合法初态，未列出的部分仍可能成立。`;

  return { seeds, exhaustive: false, total: null, unknownCount, reason };
}
