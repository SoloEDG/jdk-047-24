import type { Performance } from '../../../shared/types';
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const integer = (value: unknown, low: number, high: number) => typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;
const finite = (value: unknown, low: number, high: number) => typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
function counts(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 9 && value.every(n => integer(n, 0, 8)) && new Set(value).size === value.length;
}
function validateRehearsal(value: unknown): void {
  if (!object(value)) throw new Error('演出包含损坏的排练条件');
  if (!Array.isArray(value.originInitial) || value.originInitial.length !== 576 || !value.originInitial.every(n => n === -1 || n === 0 || n === 1)) throw new Error('排练原始条件必须为 576 个三态格');
  if (!Array.isArray(value.constraints) || value.constraints.length > 40) throw new Error('排练约束过多或格式错误');
  for (const constraint of value.constraints) {
    if (!object(constraint) || !['exact', 'twin'].includes(String(constraint.kind)) || !Array.isArray(constraint.cells) || constraint.cells.length > 16 || !constraint.cells.every(n => integer(n, 0, 575)) || !integer(constraint.count, 0, 16)) throw new Error('排练包含非法组约束');
    if (typeof constraint.id !== 'string' || !constraint.id || constraint.id.length > 80) throw new Error('排练约束缺少标识');
  }
  if (!integer(value.horizon, 1, 32)) throw new Error('排练代数不受支持');
  const rule = value.rule;
  if (!object(rule) || !counts(rule.birth) || !counts(rule.survive) || !['wrap', 'wall'].includes(String(rule.boundary))) throw new Error('排练包含非法演化规则');
  if (!Array.isArray(value.voices) || value.voices.length !== 4) throw new Error('排练必须包含四个声部');
  for (const voice of value.voices) {
    if (!object(voice) || typeof voice.name !== 'string' || voice.name.length > 20 || !['bell', 'pluck', 'bass', 'drum'].includes(String(voice.birth)) || !['bell', 'pluck', 'bass', 'drum'].includes(String(voice.death)) || !integer(voice.root, 24, 84) || !finite(voice.gain, 0, 1) || typeof voice.muted !== 'boolean') throw new Error('排练包含非法声部');
  }
  const rhythm = value.rhythm;
  if (!object(rhythm) || !finite(rhythm.bpm, 40, 200) || !Array.isArray(rhythm.gates) || rhythm.gates.length !== 4 || !rhythm.gates.every(row => Array.isArray(row) && row.length === 16 && row.every(n => typeof n === 'boolean'))) throw new Error('排练包含非法节奏');
  if (!Array.isArray(value.seed) || value.seed.length !== 576 || !value.seed.every(n => n === 0 || n === 1)) throw new Error('排练选中的初态必须是完整 576 格');
  if (!Array.isArray(value.reveals) || value.reveals.length > 576) throw new Error('排练揭示记录过多');
  for (const reveal of value.reveals) {
    if (!object(reveal) || !integer(reveal.index, 0, 575) || (reveal.value !== 0 && reveal.value !== 1)) throw new Error('排练揭示记录损坏');
  }
}

export function validatePerformance(value: unknown): asserts value is Performance {
  if (!object(value) || value.version !== 1 || value.size !== 24 || typeof value.id !== 'string' || value.id.length > 100 || !value.id || typeof value.name !== 'string' || value.name.length > 100 || typeof value.created !== 'string' || !Number.isFinite(Date.parse(value.created)) || !Array.isArray(value.frames) || value.frames.length < 1 || value.frames.length > 512) throw new Error('演出文件的版本、尺寸或帧数不受支持');
  for (const frame of value.frames) {
    if (!object(frame) || !integer(frame.generation, 0, Number.MAX_SAFE_INTEGER) || !Array.isArray(frame.input) || frame.input.length !== 576 || !frame.input.every(n => n === 0 || n === 1) || typeof frame.outputHash !== 'string' || !/^[a-f0-9]{8}$/.test(frame.outputHash)) throw new Error('演出包含损坏的网格或校验值');
    const rule = frame.rule;
    if (!object(rule) || !counts(rule.birth) || !counts(rule.survive) || !['wrap', 'wall'].includes(String(rule.boundary))) throw new Error('演出包含非法演化规则');
    if (!Array.isArray(frame.voices) || frame.voices.length !== 4) throw new Error('演出必须包含四个声部');
    for (const voice of frame.voices) {
      if (!object(voice) || typeof voice.name !== 'string' || voice.name.length > 20 || !['bell', 'pluck', 'bass', 'drum'].includes(String(voice.birth)) || !['bell', 'pluck', 'bass', 'drum'].includes(String(voice.death)) || !integer(voice.root, 24, 84) || !finite(voice.gain, 0, 1) || typeof voice.muted !== 'boolean') throw new Error('演出包含非法声部');
    }
    const rhythm = frame.rhythm;
    if (!object(rhythm) || !finite(rhythm.bpm, 40, 200) || !Array.isArray(rhythm.gates) || rhythm.gates.length !== 4 || !rhythm.gates.every(row => Array.isArray(row) && row.length === 16 && row.every(n => typeof n === 'boolean'))) throw new Error('演出包含非法节奏');
  }
  if ('rehearsal' in value && value.rehearsal !== undefined) validateRehearsal(value.rehearsal);
}
