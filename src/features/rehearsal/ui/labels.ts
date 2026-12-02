import type { Voice } from '../../../shared/types';

export function voiceShort(region: number): string {
  return ['西北', '东北', '西南', '东南'][region] ?? `声部 ${region + 1}`;
}

export function voiceName(voices: Voice[], region: number): string {
  return voices[region]?.name ?? voiceShort(region);
}

export function noteLabel(index: number, kind: 'birth' | 'death', size: number): string {
  return `${kind === 'birth' ? '生' : '亡'} (${index % size},${Math.floor(index / size)})`;
}

export function stateLabel(state: 0 | 1 | -1): string {
  return state === 1 ? '必活' : state === 0 ? '必空' : '未定';
}

/** 演出重放前显示排练成员结论。 */
export function membershipLabel(ok: boolean, reason: string): string {
  return ok ? '属于原排练集合' : `不属于原排练集合 · ${reason}`;
}
