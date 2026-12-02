import type { BandDocument } from '../../../shared/types';
import { ruleLabel } from '../../rules';
import { closeConditions } from '../lib/conditions';
import type {
  CandidateSeed, GroupConstraint, Possibility, Rehearsal, RevealEpisode, SeedState,
} from '../model/types';
import type { RehearsalTool } from '../useRehearsal';
import { BeatStrip } from './BeatStrip';
import { RehearsalCanvas } from './RehearsalCanvas';
import { noteLabel, stateLabel, voiceName } from './labels';

interface Props {
  document: BandDocument;
  rehearsal: Rehearsal | null;
  possibility: Possibility | null;
  selected: CandidateSeed | null;
  inspect: number;
  inspectCell: number;
  tool: RehearsalTool;
  selection: number[];
  exactCount: number;
  onExactCount: (count: number) => void;
  episodes: { index: number; generation: number; state: 0 | 1 }[];
  onInspectCell: (index: number) => void;
  reveal: RevealEpisode | null;
  status: string;
  conflict: string;
  auditioning: string;
  auditioningSeed: string;
  onOpen: (mode: 'current' | 'unknown') => void;
  onClose: () => void;
  onTool: (tool: RehearsalTool) => void;
  onHorizon: (horizon: number) => void;
  onPaint: (from: number, to: number) => void;
  onToggle: (index: number) => void;
  onLock: () => void;
  onUnlock: () => void;
  onAddConstraint: (kind: 'exact' | 'twin', count: number) => void;
  onRemoveConstraint: (id: string) => void;
  onSelectCandidate: (hash: string) => void;
  onInspect: (generation: number) => void;
  onAudition: (candidate: CandidateSeed) => void;
  onLoad: (candidate: CandidateSeed) => void;
  onStopAudition: () => void;
  /** 演出重放时冻结排练交互，避免与回放帧抢工作区。 */
  disabled: boolean;
}

const tools: { id: RehearsalTool; label: string; hint: string }[] = [
  { id: 'alive', label: '必活', hint: '画下已知存活' },
  { id: 'empty', label: '必空', hint: '画下已知为空' },
  { id: 'unknown', label: '未定', hint: '擦回未知' },
  { id: 'select', label: '选格', hint: '为组约束圈选未知格' },
];

export function RehearsalPanel(props: Props) {
  const { document, rehearsal, possibility } = props;
  if (!rehearsal) {
    return <section className="panel rehearsal-panel" aria-label="排练">
      <div className="section-heading"><div><span className="eyebrow">REHEARSAL</span><h2>排练工作台</h2><p className="hint">用未决定的初始图案排练，先看清哪些声音已经确定；规则与声部保持固定。</p></div>
        <div className="rehearsal-open"><button disabled={props.disabled} onClick={() => props.onOpen('current')}>从当前图案打开</button><button disabled={props.disabled} onClick={() => props.onOpen('unknown')}>全部未知</button></div>
      </div>
      <p className="hint">打开后可把格子擦成未知，在一组未知格上写下“恰有几格存活”或“两格同态”，再锁定排练代数。</p>
    </section>;
  }

  const locked = rehearsal.phase === 'locked';
  const conditionDisplay: SeedState[] = locked && possibility
    ? possibility.generations[props.inspect]?.states ?? possibility.initialDetermined
    : closeConditions(rehearsal.initial, rehearsal.constraints, rehearsal.size).states;
  const covered = !locked || (possibility?.exhaustive ?? false);
  const generation = locked && possibility ? possibility.generations[props.inspect] : null;
  const beatsAt = possibility?.beats.filter(beat => beat.generation === props.inspect) ?? [];
  const unknownCount = conditionDisplay.filter(value => value === -1).length;
  const clipped = possibility?.clippedBirths ?? 0;
  const selectionCount = props.selection.length;

  return <section className="panel rehearsal-panel" aria-label="排练">
    <div className="section-heading">
      <div><span className="eyebrow">REHEARSAL</span><h2>排练工作台</h2>
        <p className="hint">固定规则 {ruleLabel(locked ? rehearsal.lock.rule : document.rule)} · 覆盖 {rehearsal.horizon} 拍 · {locked ? '已锁定' : '草稿'}</p>
      </div>
      <div className="rehearsal-open">
        {!locked && <label className="horizon-label">排练代数<input aria-label="排练代数" type="number" min="1" max="32" disabled={props.disabled} value={rehearsal.horizon} onChange={event => props.onHorizon(Number(event.target.value))}/></label>}
        {locked ? <button disabled={props.disabled} onClick={props.onUnlock}>回到草稿</button> : <button className="primary" disabled={props.disabled} onClick={props.onLock}>锁定并排练</button>}
        <button disabled={props.disabled} onClick={props.onClose}>关闭排练</button>
      </div>
    </div>

    {props.conflict && <div className="rehearsal-alert" role="alert"><strong>条件冲突</strong><span>{props.conflict}</span></div>}
    {props.status && !props.conflict && <div className="rehearsal-status" role="status">{props.status}</div>}

    {!locked && <div className="rehearsal-tools">
      <div className="tool-row">{tools.map(tool => <button key={tool.id} disabled={props.disabled} className={props.tool === tool.id ? 'active' : ''} aria-pressed={props.tool === tool.id} title={tool.hint} onClick={() => props.onTool(tool.id)}>{tool.label}</button>)}</div>
      <div className="constraint-row">
        <span className="selection-count">已选 {selectionCount} 格</span>
        <button disabled={selectionCount < 1} onClick={() => props.onAddConstraint('exact', 1)}>恰 1 格活</button>
        <label className="exact-label">恰<input aria-label="恰有几格存活" type="number" min="0" max={Math.max(selectionCount, 1)} value={props.exactCount} onChange={event => props.onExactCount(Number(event.target.value))}/>格活<button disabled={props.disabled || selectionCount < 1} onClick={() => props.onAddConstraint('exact', props.exactCount)}>加入</button></label>
        <button disabled={props.disabled || selectionCount < 1} onClick={() => props.onAddConstraint('exact', selectionCount)}>恰全活</button>
        <button disabled={props.disabled || selectionCount < 1} onClick={() => props.onAddConstraint('exact', 0)}>恰全空</button>
        <button disabled={props.disabled || selectionCount !== 2} onClick={() => props.onAddConstraint('twin', 0)}>两格同态</button>
      </div>
    </div>}

    {locked && <div className="rehearsal-tools">
      <div className="tool-row">
        <button disabled={props.disabled} className={props.tool === 'reveal-alive' ? 'active' : ''} aria-pressed={props.tool === 'reveal-alive'} onClick={() => props.onTool('reveal-alive')}>揭示必活</button>
        <button disabled={props.disabled} className={props.tool === 'reveal-empty' ? 'active' : ''} aria-pressed={props.tool === 'reveal-empty'} onClick={() => props.onTool('reveal-empty')}>揭示必空</button>
        <button disabled={props.disabled} className={props.tool === 'select' ? 'active' : ''} aria-pressed={props.tool === 'select'} onClick={() => props.onTool('select')}>检查</button>
      </div>
      <p className="hint reveal-hint">在网格上点击未定格揭示取值；条件不相容时会指出冲突并保留原排练。</p>
      {props.disabled && <p className="hint">重放期间排练冻结；结束后可继续揭示或试听。</p>}
    </div>}

    <div className="rehearsal-body">
      <div className="rehearsal-stage">
        <div className="rehearsal-stage-head">
          <span className="mono">{locked ? `GEN ${String(props.inspect).padStart(4, '0')}` : '初态条件'}</span>
          {locked && <input type="range" aria-label="检查代数" min="0" max={rehearsal.horizon} value={props.inspect} onChange={event => props.onInspect(Number(event.target.value))}/>}
          {!covered && <b className="uncovered-badge">未完全覆盖</b>}
        </div>
        <div className={`canvas-frame rehearsal-frame ${!covered ? 'partial' : ''}`}>
          <RehearsalCanvas states={conditionDisplay} size={rehearsal.size}
            selected={props.selection} inspect={-1}
            paintable={!props.disabled && !locked && props.tool !== 'select'} selectable={!props.disabled && (locked ? props.tool !== 'alive' && props.tool !== 'empty' && props.tool !== 'unknown' : props.tool === 'select')}
            onPaint={props.onPaint} onToggle={props.onToggle}/>
          {!covered && <div className="uncovered-overlay" aria-hidden="true"><span>部分未来尚未计算</span></div>}
        </div>
        <div className="rehearsal-stats">
          <span><i className="dot alive"/>必活 <strong>{conditionDisplay.filter(value => value === 1).length}</strong></span>
          <span><i className="dot empty"/>必空 <strong>{conditionDisplay.filter(value => value === 0).length}</strong></span>
          <span><i className="dot unknown"/>未定 <strong>{unknownCount}</strong></span>
          {generation && <span className="mono">本代确定 {generation.determined} / {generation.states.length}</span>}
        </div>
        {locked && props.inspectCell >= 0 && <InspectCard
          index={props.inspectCell}
          size={rehearsal.size}
          possibility={possibility}
          locked
          onClose={() => props.onInspectCell(props.inspectCell)}
        />}
        {locked && <p className="hint">锁定后网格显示检查代的必活、必空与未定；用“检查”点选一格查看它的未来。</p>}
        {!locked && <p className="hint">点选或拖动画笔。斜线格为未知；金色描边为组约束选中的格。</p>}
      </div>

      <div className="rehearsal-side">
        {!locked && <div className="constraint-list">
          <h3>组约束</h3>
          {rehearsal.constraints.length === 0 ? <p className="empty-takes">还没有约束。选中未知格后加入“恰几格存活”或“两格同态”。</p>
            : rehearsal.constraints.map(constraint => <ConstraintRow key={constraint.id} constraint={constraint} onRemove={props.onRemoveConstraint}/>)}
          <p className="hint">约束按整组联合判断：两条互斥的分支不会被独立拼成同一和弦。</p>
        </div>}

        {locked && possibility && <div className="possibility-block">
          <h3>覆盖范围</h3>
          <p className="coverage-note">{possibility.note}</p>
          {possibility.uncoveredReason && <p className="coverage-warn" role="note">未覆盖：{possibility.uncoveredReason}</p>}
          <div className="coverage-stats mono">
            <span>{possibility.exhaustive ? `${possibility.coveredWorlds} 份初态` : `已覆盖 ${possibility.coveredWorlds} 份`}</span>
            <span>{possibility.unknownCount} 个未知格</span>
          </div>
          {clipped > 0 && <p className="coverage-warn" role="note">听不到：{clipped} 个确定出生在所有已覆盖初态中都因门控或声部截音上限未发声。</p>}
          {props.reveal && <p className="reveal-note" role="status">揭示 {noteLabel(props.reveal.index, 'birth', rehearsal.size).slice(1)} 为{stateLabel(props.reveal.value)}：{props.reveal.also.length} 格同步确定。</p>}
        </div>}

        {locked && possibility && possibility.alternatives.length > 0 && <div className="possibility-block">
          <h3>仍两可的已知格</h3>
          <p className="hint">这些格在排练集合中两种取值都成立；不能把两种可能独立拼成同一和弦。</p>
          <ul className="alternative-list">{possibility.alternatives.slice(0, 6).map(alt => <li key={alt.index}><span className="mono">{noteLabel(alt.index, 'birth', rehearsal.size).slice(1)}</span><span>两种解释：#{shortHash(alt.alive)} / #{shortHash(alt.empty)}</span></li>)}</ul>
        </div>}
      </div>
    </div>

    {locked && possibility && <>
      <div className="beat-section">
        <div className="section-heading"><div><h3>每拍确定性</h3><p className="hint">必发与可能以每个完整初态的真实演化求交集/并集；截音风险单独标出。</p>
          {!possibility.exhaustive && <p className="coverage-warn" role="note">覆盖未穷举：只列已覆盖初态中出现的音，不宣称任何“必发”。</p>}</div></div>
        <BeatStrip beats={possibility.beats} horizon={rehearsal.horizon}/>
        <div className="beat-detail">{beatsAt.map(beat => <div className={`beat-voice region-${beat.region}`} key={beat.region}>
          <strong>{voiceName(document.voices, beat.region)}</strong>
          <span className="gate-tag">{beat.muted ? '静音' : beat.gateOpen ? '门控开' : '门控关'}</span>
          <span>必发 {beat.must.length}</span>
          <span>可能 {beat.may.length}</span>
          {beat.risky.length > 0 && <span className="risk-tag">截音风险 {beat.risky.length}</span>}
          {beat.silent.length > 0 && <span className="silent-tag">确定但听不到 {beat.silent.length}</span>}
        </div>)}</div>
      </div>

      <div className="candidate-section">
        <div className="section-heading"><div><h3>完整解释</h3><p className="hint">每份都是排练集合中的完整初态。确定性不足时可只试听选中的解释；试听不改变排练。</p></div>
          {props.auditioning && <div className="audition-live"><span>{props.auditioningSeed} · {props.auditioning}</span><button onClick={props.onStopAudition}>停止试听</button></div>}</div>
        <div className="candidate-list">{possibility.candidates.map(candidate => <div className={`candidate-row ${props.selected?.hash === candidate.hash ? 'selected' : ''}`} key={candidate.hash}>
          <div><strong>{candidate.label}</strong><small className="mono">#{candidate.hash} · 与 A 差 {candidate.differing} 格</small></div>
          <button disabled={props.disabled} onClick={() => props.onAudition(candidate)}>试听</button>
          <button disabled={props.disabled} onClick={() => props.onSelectCandidate(candidate.hash)}>选中</button>
          <button disabled={props.disabled} onClick={() => props.onLoad(candidate)}>载入演奏区</button>
        </div>)}</div>
        <p className="hint mono">原始条件指纹 {fingerprint(rehearsal)}</p>
      </div>
    </>}
  </section>;
}

function InspectCard({ index, size, possibility, locked, onClose }: { index: number; size: number; possibility: Possibility | null; locked: boolean; onClose: () => void }) {
  const name = `${index % size}, ${Math.floor(index / size)}`;
  const alternative = possibility?.alternatives.find(entry => entry.index === index);
  const initial = possibility?.initialDetermined[index] ?? -1;
  // 该格仍两可：未来不宜显示成未定，否则会让人以为整代都没算出来。
  const futures = possibility?.generations.map(generation => ({
    generation: generation.generation,
    state: generation.covered ? generation.states[index] : -1,
    covered: generation.covered,
  })) ?? [];
  return <div className="inspect-card" role="dialog" aria-label={`检查格 ${name}`}>
    <div className="inspect-head"><strong className="mono">格 ({name})</strong><button onClick={onClose}>×</button></div>
    <p className="hint">{locked ? '初态' : '当前条件'}：{stateLabel(initial as 0 | 1 | -1)}{alternative ? '（两种取值都可能）' : ''}</p>
    <div className="inspect-futures mono">{futures.map(entry => <span key={entry.generation} className={`future ${entry.covered ? `state-${entry.state}` : 'state-uncovered'}`} title={entry.covered ? `第 ${entry.generation} 代` : '该代尚未覆盖'}>{entry.generation}:{!entry.covered ? '×' : entry.state === -1 ? '?' : entry.state}</span>)}</div>
    {alternative && <p className="inspect-alt">两可：两种完整解释 #{shortHash(alternative.alive)} / #{shortHash(alternative.empty)} 分别取 1 / 0。</p>}
    {!alternative && initial !== -1 && <p className="hint">该格在当前覆盖内取值一致。</p>}
    {possibility && !possibility.exhaustive && <p className="hint">覆盖未穷举，未列出的初态仍可能让该格不同。</p>}
  </div>;
}

function ConstraintRow({ constraint, onRemove }: { constraint: GroupConstraint; onRemove: (id: string) => void }) {
  const label = constraint.kind === 'twin' ? '两格同态' : `恰 ${constraint.count} 格存活`;
  return <div className="constraint-item">
    <strong>{label}</strong>
    <span className="mono">{[...constraint.cells].join(', ').slice(0, 46) || '—'}</span>
    <button aria-label={`删除约束 ${label}`} onClick={() => onRemove(constraint.id)}>×</button>
  </div>;
}

function shortHash(seed: number[]): string {
  let hash = 2166136261;
  for (const value of seed) {
    hash ^= value;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function fingerprint(rehearsal: Rehearsal): string {
  const source = rehearsal.origin ? rehearsal.origin.initial : rehearsal.initial;
  let hash = 2166136261;
  for (const value of source) {
    hash ^= value === -1 ? 2 : value;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function stateText(state: SeedState): string {
  return stateLabel(state);
}
