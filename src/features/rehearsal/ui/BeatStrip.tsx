import { useEffect, useRef } from 'react';
import type { VoiceBeat } from '../model/types';
import { voiceShort } from './labels';

interface Props {
  /** 每声部每拍的确定性；可能缺代（未覆盖）。 */
  beats: VoiceBeat[];
  horizon: number;
}

const strokeByKind = { must: '#2f6b63', may: '#c69a52', risky: '#b0743d', silent: '#c7ccd2' };

/**
 * 拍级确定性条：每行一个声部，每列一拍。
 * 显示必发、可能、确定但受截音影响、以及确定却听不到的变化。
 */
export function BeatStrip({ beats, horizon }: Props) {
  const width = Math.max(320, horizon * 42);
  const height = 4 * 34 + 18;
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!context || !canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    context.scale(dpr, dpr);
    context.clearRect(0, 0, width, height);
    context.font = '10px "IBM Plex Mono", monospace';
    for (let generation = 0; generation < horizon; generation++) {
      const x = generation * 42;
      for (let region = 0; region < 4; region++) {
        const beat = beats.find(value => value.region === region && value.generation === generation);
        const y = 14 + region * 34;
        const cw = 36;
        context.fillStyle = '#f1f3f6';
        context.fillRect(x + 2, y + 3, cw, 22);
        if (!beat) {
          context.fillStyle = '#aeb7c1';
          context.fillText('?', x + 16, y + 18);
          continue;
        }
        const marks = [
          ...beat.must.map(() => 'must'),
          ...beat.may.map(() => 'may'),
          ...beat.risky.map(() => 'risky'),
          ...beat.silent.map(() => 'silent'),
        ];
        const shown = marks.slice(0, 8);
        for (let i = 0; i < shown.length; i++) {
          context.fillStyle = strokeByKind[shown[i] as keyof typeof strokeByKind];
          context.fillRect(x + 3 + i * 4.2, y + 4, 3, 20);
        }
        if (shown.length === 0) {
          context.fillStyle = '#c3cad2';
          context.fillText('—', x + 15, y + 18);
        }
      }
      context.fillStyle = '#8a98a5';
      context.fillText(String(generation + 1).padStart(2, '0'), x + 10, 10);
    }
    for (let region = 0; region < 4; region++) {
      context.fillStyle = ['#367e89', '#d77b60', '#7472a3', '#af8d4e'][region];
      context.fillText(voiceShort(region), 2, 14 + region * 34 + 16);
    }
  }, [beats, horizon, width, height]);

  return <div className="beat-strip">
    <canvas ref={canvasRef} style={{ width, height }} role="img" aria-label="每声部每拍的必发与可能音"/>
    <p className="legend"><span><i className="mark must"/>必发</span><span><i className="mark may"/>可能</span><span><i className="mark risky"/>截音风险</span><span><i className="mark silent"/>确定但听不到</span></p>
  </div>;
}
