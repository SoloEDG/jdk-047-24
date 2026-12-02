import type { CellEvent, EventKind, Note, Voice } from '../../../shared/types';
import { regionAt } from '../../../shared/grid';

const scale = [0, 2, 4, 7, 9];

/** 每声部每代最多保留的变化数；超出的事件不会发声。 */
export const EVENTS_PER_VOICE = 8;

/** 单格事件到某个声部的音符；实时演奏与排练确定性共用同一映射。 */
export function noteFor(index: number, kind: EventKind, voice: Voice, size: number): Note {
  const x = index % size;
  const y = Math.floor(index / size);
  const region = regionAt(x, y, size);
  const rank = size - 1 - y;
  const midi = Math.min(108, voice.root + Math.floor(rank / scale.length) * 12 + scale[rank % scale.length]);
  return {
    index,
    region,
    kind,
    instrument: voice[kind],
    midi,
    pan: x / (size - 1) * 2 - 1,
    gain: voice.gain * (kind === 'death' ? 0.55 : 1),
    duration: kind === 'birth' ? 0.24 : 0.12,
  };
}

export function mapEvents(events: CellEvent[], voices: Voice[], size: number): Note[] {
  const counts = [0, 0, 0, 0];
  const notes: Note[] = [];
  for (const event of events) {
    const region = regionAt(event.x, event.y, size);
    const voice = voices[region];
    if (voice.muted || counts[region] >= EVENTS_PER_VOICE) continue;
    counts[region]++;
    notes.push(noteFor(event.index, event.kind, voice, size));
  }
  return notes;
}
