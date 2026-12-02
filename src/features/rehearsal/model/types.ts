import type { EventKind, Grid, Note, Rhythm, Rule, Voice } from '../../../shared/types';

/** 初始条件中每格的三态：1 必活，0 必空，-1 未知。 */
export type SeedState = 0 | 1 | -1;

export type ConstraintKind = 'exact' | 'twin';

/** 一组未知格上的联合约束；不是逐格独立传播。 */
export interface GroupConstraint {
  id: string;
  kind: ConstraintKind;
  /** 有序格号。exact 用整组，twin 只用前两个。 */
  cells: number[];
  /** exact 的存活目标；twin 为 0。 */
  count: number;
}

export interface RehearsalLock {
  rule: Rule;
  voices: Voice[];
  rhythm: Rhythm;
}

/** 锁定时的原始未知条件；录制与重放的成员关系都以它为准。 */
export interface RehearsalOrigin {
  size: number;
  initial: SeedState[];
  constraints: GroupConstraint[];
  horizon: number;
  lock: RehearsalLock;
}

export interface Reveal {
  index: number;
  value: 0 | 1;
}

export interface Rehearsal {
  id: string;
  created: string;
  size: number;
  phase: 'draft' | 'locked';
  /** 指定排练代数：覆盖第 0 代到第 horizon 代，发出 horizon 拍。 */
  horizon: number;
  lock: RehearsalLock;
  /** 草稿中的初态条件（含 -1）。 */
  initial: SeedState[];
  constraints: GroupConstraint[];
  reveals: Reveal[];
  /** 锁定时冻结的原始条件；草稿阶段为 null。 */
  origin: RehearsalOrigin | null;
}

export interface DeterminismEpisode {
  index: number;
  generation: number;
  state: 0 | 1;
}

/** 一次用户在网格上揭示后的结果；冲突时保留原排练。 */
export interface RevealEpisode {
  index: number;
  value: 0 | 1;
  /** 同步收窄后一并变确定的格（可能来自条件闭包）。 */
  also: { index: number; value: 0 | 1 }[];
  conflict: string;
}

/** 一个真实存在于某份完整初态演化中的音符。 */
export interface BeatNote {
  index: number;
  kind: EventKind;
  note: Note;
  /** 覆盖到这份初态的已覆盖世界数。 */
  worlds: number;
}

export interface SilentEvent {
  index: number;
  kind: EventKind;
  note: Note;
  reason: 'gate' | 'mute' | 'cap';
  worlds: number;
}

/** 某声部某一拍的确定性。 */
export interface VoiceBeat {
  generation: number;
  /** 0 起的节奏步，对应 RhythmPanel 第 step+1 步。 */
  step: number;
  region: number;
  gateOpen: boolean;
  muted: boolean;
  /** 在每一份已覆盖初态中都会发出。 */
  must: BeatNote[];
  /** 只在部分已覆盖初态中发出；不保证同拍共存。 */
  may: BeatNote[];
  /** 确定发生、但并非每份初态都听得到（截音上限等）。 */
  risky: BeatNote[];
  /** 确定发生、但当拍在所有已覆盖初态中都听不到。 */
  silent: SilentEvent[];
}

export interface CertainEvent {
  index: number;
  kind: EventKind;
}

export interface GenerationCertainty {
  generation: number;
  /** -1 仍未知，0/1 已确定。 */
  states: SeedState[];
  determined: number;
  unknown: number;
  /** 该代是否在穷举覆盖内；false 表示有部分尚未计算。 */
  covered: boolean;
  /** 该代确定死亡或出生的事件（跨全部已覆盖世界）。 */
  birthsCertain: number;
  deathsCertain: number;
  birthsPossible: number;
  deathsPossible: number;
}

export interface RevealedEpisode {
  index: number;
  value: 0 | 1;
  /** 由这次揭示同步确定的其他格（条件闭包）。 */
  also: { index: number; value: 0 | 1; generation: number }[];
  /** 揭示后是否变得互斥。 */
  conflict: string;
}

export interface CandidateSeed {
  id: string;
  label: string;
  seed: Grid;
  /** 与解释 A 不同的格数；解释 A 为 0。 */
  differing: number;
  hash: string;
  /** 是否属于完整覆盖集合（抽样时每份仍都是合法完整初态）。 */
  complete: boolean;
}

export interface SeedAlternative {
  index: number;
  /** 该格为 1 的一份完整解释。 */
  alive: Grid;
  /** 该格为 0 的一份完整解释。 */
  empty: Grid;
}

export interface Possibility {
  horizon: number;
  /** 生成这份可能性的条件指纹，用于揭示后同步判断。 */
  conditionKey: string;
  /** 穷举到的世界数；未穷举时为 null。 */
  worldCount: number | null;
  /** 实际覆盖的完整解释数。 */
  coveredWorlds: number;
  exhaustive: boolean;
  /** 未穷举时的具体原因。 */
  uncoveredReason: string;
  unknownCount: number;
  /** 覆盖范围的人类可读摘要。 */
  note: string;
  /** 当前条件的收窄结果（含 -1）。 */
  initialDetermined: SeedState[];
  /** 第 0 代到第 horizon 代；未覆盖时为 null。 */
  generations: GenerationCertainty[];
  /** 第 0 到 horizon-1 拍 × 4 声部。 */
  beats: VoiceBeat[];
  candidates: CandidateSeed[];
  /** 每个仍两可的已知格，给出两个不同完整解释。 */
  alternatives: SeedAlternative[];
  /** 确定发生、但在所有已覆盖初态中都听不到的出生数量（门控或截音）。 */
  clippedBirths: number;
  /** 条件互斥、没有任何合法初态时的提示。 */
  conflict: string;
  /** 本次揭示同步确定的格（若由揭示触发）。 */
  episode: RevealEpisode | null;
}

export type VerifyResult =
  | { ok: true; seed: Grid; hash: string }
  | { ok: false; reason: string };

export type { EventKind, Grid, Note, Rule, Voice };
