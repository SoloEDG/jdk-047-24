import { useEffect, useRef } from 'react';
import type { SeedState } from '../model/types';
import { regionAt } from '../../../shared/grid';

interface Props {
  states: readonly SeedState[];
  size: number;
  selected: number[];
  /** 当前正在检查的格（用于揭示面板）。 */
  inspect: number;
  /** 是否允许绘制条件（草稿期）。 */
  paintable: boolean;
  /** 是否允许选择/试听。 */
  selectable: boolean;
  onPaint: (from: number, to: number) => void;
  onToggle: (index: number) => void;
}

const colors = ['#367e89', '#d77b60', '#7472a3', '#af8d4e'];

/** 三态网格：必活、必空、未定。 */
export function RehearsalCanvas({ states, size, selected, inspect, paintable, selectable, onPaint, onToggle }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<number | null>(null);
  const choice = new Set(selected);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!context || !canvas) return;
    const step = canvas.width / size;
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = y * size + x;
        const state = states[index];
        const region = regionAt(x, y, size);
        const left = x * step;
        const top = y * step;
        if (state === 1) {
          context.fillStyle = colors[region];
          context.beginPath();
          context.roundRect(left + 2.2, top + 2.2, step - 4.4, step - 4.4, 4);
          context.fill();
        } else if (state === 0) {
          context.fillStyle = '#dfe3e8';
          context.beginPath();
          context.roundRect(left + 3.4, top + 3.4, step - 6.8, step - 6.8, 2);
          context.fill();
        } else {
          context.fillStyle = '#f0f2f4';
          context.beginPath();
          context.roundRect(left + 1.6, top + 1.6, step - 3.2, step - 3.2, 2);
          context.fill();
          context.strokeStyle = '#cfd6de';
          context.lineWidth = 1;
          context.stroke();
          context.strokeStyle = '#dbe1e8';
          context.beginPath();
          context.moveTo(left + step - 3, top + 3);
          context.lineTo(left + 3, top + step - 3);
          context.stroke();
        }
        if (choice.has(index)) {
          context.strokeStyle = '#d99860';
          context.lineWidth = 2.4;
          context.beginPath();
          context.roundRect(left + 1.2, top + 1.2, step - 2.4, step - 2.4, 3);
          context.stroke();
        }
        if (index === inspect) {
          context.strokeStyle = '#314b66';
          context.lineWidth = 2;
          context.setLineDash([3, 3]);
          context.beginPath();
          context.roundRect(left + 1, top + 1, step - 2, step - 2, 3);
          context.stroke();
          context.setLineDash([]);
        }
      }
    }
    context.strokeStyle = '#bcc4ce';
    context.setLineDash([4, 6]);
    context.beginPath();
    context.moveTo(canvas.width / 2, 0); context.lineTo(canvas.width / 2, canvas.height);
    context.moveTo(0, canvas.height / 2); context.lineTo(canvas.width, canvas.height / 2);
    context.stroke();
  }, [states, size, selected, inspect]);

  function locate(event: React.PointerEvent<HTMLCanvasElement>): number {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(size - 1, Math.max(0, Math.floor((event.clientX - box.left) / box.width * size)));
    const y = Math.min(size - 1, Math.max(0, Math.floor((event.clientY - box.top) / box.height * size)));
    return y * size + x;
  }

  return <canvas ref={canvasRef} width={624} height={624} aria-label="排练三态网格：必活、必空与未知"
    role="img" className={paintable ? 'rehearsal-canvas paintable' : selectable ? 'rehearsal-canvas selectable' : 'rehearsal-canvas'}
    onPointerDown={event => {
      if (event.button !== 0) return;
      const index = locate(event);
      if (paintable) {
        event.currentTarget.setPointerCapture(event.pointerId);
        stroke.current = index;
        onPaint(index, index);
      } else if (selectable) {
        onToggle(index);
      }
    }}
    onPointerMove={event => {
      if (!paintable || stroke.current === null) return;
      onPaint(stroke.current, locate(event));
      stroke.current = locate(event);
    }}
    onPointerUp={() => { stroke.current = null; }}
    onPointerCancel={() => { stroke.current = null; }}
    onLostPointerCapture={() => { stroke.current = null; }} />;
}
