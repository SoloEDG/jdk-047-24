export type Grid = number[];
export type Boundary = 'wrap' | 'wall';
export interface Rule { birth: number[]; survive: number[]; boundary: Boundary }
export type Instrument = 'bell' | 'pluck' | 'bass' | 'drum';
export type EventKind = 'birth' | 'death';
export interface CellEvent { index: number; x: number; y: number; kind: EventKind }
export interface Voice {
  name: string;
  birth: Instrument;
  death: Instrument;
  root: number;
  gain: number;
  muted: boolean;
}
export interface Rhythm { bpm: number; gates: boolean[][] }
export interface BandDocument {
  size: number;
  seed: Grid;
  rule: Rule;
  voices: Voice[];
  rhythm: Rhythm;
}
export interface Note {
  index: number;
  region: number;
  kind: EventKind;
  instrument: Instrument;
  midi: number;
  pan: number;
  gain: number;
  duration: number;
}
export interface SeedConstraint {
  id: string;
  kind: 'exact' | 'twin';
  cells: number[];
  count: number;
}
export interface SeedReveal { index: number; value: 0 | 1 }
/** 录制时随演出保存的排练条件：原始未知条件 + 最终选中的完整初态。 */
export interface PerformanceRehearsal {
  /** 最初的未知条件快照（含 -1）。 */
  originInitial: number[];
  constraints: SeedConstraint[];
  horizon: number;
  rule: Rule;
  voices: Voice[];
  rhythm: Rhythm;
  /** 最终选中的完整初态（0/1）。 */
  seed: Grid;
  reveals: SeedReveal[];
}
export interface PerformanceFrame {
  generation: number;
  input: Grid;
  rule: Rule;
  voices: Voice[];
  rhythm: Rhythm;
  outputHash: string;
}
export interface Performance {
  version: 1;
  id: string;
  name: string;
  created: string;
  size: number;
  frames: PerformanceFrame[];
  /** 从排练中录制时存在；重放前据此核实初态属于原排练集合。 */
  rehearsal?: PerformanceRehearsal;
}
export interface Evolution {
  grid: Grid;
  events: CellEvent[];
}
