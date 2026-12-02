import { useEffect, useRef, useState } from 'react';
import type { Performance, Grid, BandDocument } from '../shared/types';
import { frameDocument } from '../shared/copy';
import { gridHash } from '../shared/grid';
import { RulesPanel } from '../features/rules';
import { GridPanel, evolve, makePattern, paintLine } from '../features/grid';
import type { PatternName } from '../features/grid';
import { MappingPanel, createAudioEngine, mapEvents } from '../features/mapping';
import { RhythmPanel, gateNotes, stepDuration } from '../features/rhythm';
import { RecordingPanel, appendFrame, createTake, exportPerformance, MAX_FRAMES } from '../features/recording';
import { RehearsalPanel, useRehearsal, auditionSeed, rehearsalSnapshot, verifyMembership, attachRehearsal, lockMatches, satisfies, rehearsalDigest } from '../features/rehearsal';
import { useBand } from './useBand';
import { useArchive } from './useArchive';
import { useTransport } from './useTransport';
import { TransportBar } from './TransportBar';
export function App() {
  const band = useBand();
  const archive = useArchive();
  const engine = useRef<ReturnType<typeof createAudioEngine> | null>(null);
  engine.current ??= createAudioEngine();
  const [sound, setSound] = useState(false);
  const audible = useRef(false);
  const [busy, setBusy] = useState(false);
  const operation = useRef(0);
  const [recording, setRecording] = useState(false);
  const take = useRef<Performance | null>(null);
  const [frameCount, setFrameCount] = useState(0);
  const [replaying, setReplaying] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const replay = useRef<{ take: Performance; index: number; saved: { document: BandDocument; grid: Grid; generation: number } } | null>(null);
  const randomSeed = useRef(47);
  const rehearsal = useRehearsal();
  const [audition, setAudition] = useState('');
  const [auditionSeedText, setAuditionSeed] = useState('');
  const auditionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const soundRef = useRef(sound);
  soundRef.current = sound;
  useEffect(() => () => {
    engine.current?.dispose();
    if (auditionTimer.current) clearTimeout(auditionTimer.current);
  }, []);
  function stopAudition() {
    if (auditionTimer.current) clearTimeout(auditionTimer.current);
    auditionTimer.current = null;
    setAudition('');
    setAuditionSeed('');
  }
  async function playAudition(seed: Grid, horizon: number, rule: BandDocument['rule'], voices: BandDocument['voices'], rhythm: BandDocument['rhythm']) {
    stopAudition();
    transport.stop();
    const usable = soundRef.current ? await enableSound() : false;
    const result = auditionSeed(seed, band.document.size, rule, voices, rhythm, horizon);
    if (!usable) {
      const total = result.generations.reduce((sum, frame) => sum + frame.notes.length, 0);
      rehearsal.setStatus(`声音未开启：所选解释的 ${horizon} 拍共 ${total} 个可听音；开启声音后可试听整段真实演化。`);
      return;
    }
    let index = 0;
    const step = 60000 / rhythm.bpm / 2;
    const run = () => {
      const frame = result.generations[index];
      if (!frame) { setAudition(''); auditionTimer.current = null; return; }
      engine.current?.play(frame.notes);
      const silentCount = frame.capped;
      setAudition(`试听第 ${frame.generation + 1} 拍 · ${frame.notes.length} 音${silentCount ? ` · ${silentCount} 个截音` : ''}`);
      index++;
      auditionTimer.current = setTimeout(run, step);
    };
    run();
  }
  function finishRecording() {
    if (take.current?.frames.length) {
      const snapshot = band.current.current.rehearsalSnapshot;
      archive.store(snapshot ? attachRehearsal(take.current, snapshot) : take.current);
    }
    else archive.setStatus('录制尚未包含演化，可单步或开始演奏。');
    take.current = null;
    setRecording(false);
  }
  function endReplay() {
    const active = replay.current;
    if (active) band.restore(active.saved);
    replay.current = null;
    setReplaying(false);
    const note = active?.take.rehearsal ? `重放结束：${rehearsalDigest(active.take)} 已核实属于原排练集合。` : '重放结束，已回到演出前的工作区。';
    archive.setStatus(note);
  }
  function publish(document: BandDocument, input: Grid, generation: number) {
    const output = evolve(input, document.size, document.rule);
    const notes = gateNotes(mapEvents(output.events, document.voices, document.size), document.rhythm, generation);
    band.updateGrid(output.grid, generation + 1);
    band.setEvents(output.events);
    band.setNotes(notes);
    if (audible.current) engine.current?.play(notes);
    return output;
  }
  function tick(): number | null {
    const active = replay.current;
    if (active) {
      const frame = active.take.frames[active.index];
      if (!frame) { endReplay(); return null; }
      const document = frameDocument(frame, active.take.size);
      const verified = evolve(frame.input, document.size, document.rule);
      if (gridHash(verified.grid) !== frame.outputHash) {
        endReplay(); archive.setStatus('录制校验失败，已恢复工作区。'); return null;
      }
      band.updateDocument(document);
      publish(document, frame.input, frame.generation);
      active.index++;
      setReplayIndex(active.index);
      return stepDuration(frame.rhythm);
    }
    const { document, grid, generation } = band.current.current;
    const output = publish(document, grid, generation);
    if (take.current) {
      take.current = appendFrame(take.current, document, grid, generation, output.grid);
      setFrameCount(take.current.frames.length);
      if (take.current.frames.length === MAX_FRAMES) finishRecording();
    }
    return stepDuration(document.rhythm);
  }
  const transport = useTransport(tick, () => engine.current?.stop());
  async function enableSound(): Promise<boolean> {
    try { await engine.current?.unlock(); return true; }
    catch { archive.setStatus('浏览器未能启动声音，可继续无声演化。'); return false; }
  }
  async function play() {
    if (transport.running) { transport.stop(); return; }
    const token = ++operation.current;
    setBusy(true);
    if (soundRef.current) audible.current = await enableSound();
    if (token === operation.current) transport.start();
    setBusy(false);
  }
  function reset() {
    operation.current++;
    transport.stop();
    stopAudition();
    if (replay.current) endReplay();
    else { band.updateGrid([...band.current.current.document.seed], 0); band.setEvents([]); band.setNotes([]); }
  }
  function pattern(name: PatternName) {
    transport.stop();
    const document = band.current.current.document;
    const grid = makePattern(name, document.size, randomSeed.current++);
    band.updateDocument({ ...document, seed: [...grid] });
    band.updateGrid(grid, 0); band.setEvents([]); band.setNotes([]);
  }
  function paint(from: number, to: number, value: number) {
    const document = band.current.current.document;
    const grid = paintLine(band.current.current.grid, document.size, from, to, value);
    band.updateGrid(grid);
    if (band.current.current.generation === 0) band.updateDocument({ ...document, seed: [...grid] });
  }
  function paintCondition(from: number, to: number) {
    const tool = rehearsal.view.tool;
    const value = tool === 'alive' ? 1 : tool === 'empty' ? 0 : -1;
    rehearsal.paintLine(from, to, value);
  }
  function revealCell(index: number) {
    const tool = rehearsal.view.tool;
    if (tool === 'reveal-alive') rehearsal.reveal(index, 1);
    else if (tool === 'reveal-empty') rehearsal.reveal(index, 0);
    else rehearsal.toggleCell(index);
  }
  function lockRehearsalNow() {
    // 锁定时冻结当前规则与声部；之后修改演奏区设置不会悄悄改变已锁定的排练。
    rehearsal.lock(band.document);
  }
  function loadCandidate(candidate: { seed: Grid; label: string; hash: string }) {
    if (rehearsal.view.rehearsal?.phase === 'locked') {
      const state = rehearsal.view.rehearsal;
      const origin = state.origin;
      const reason = origin ? satisfies(origin.initial, state.constraints, candidate.seed, band.document.size) : '';
      if (reason) { archive.setStatus(`无法载入 ${candidate.label}：${reason}`); return; }
    }
    const document = structuredClone(band.current.current.document);
    document.seed = [...candidate.seed];
    band.updateDocument(document);
    band.updateGrid([...candidate.seed], 0);
    band.setEvents([]); band.setNotes([]);
    transport.stop();
    stopAudition();
    operation.current++;
    if (take.current) { take.current = null; setRecording(false); setFrameCount(0); }
    archive.setStatus(`已载入 ${candidate.label} 到演奏区，可单步或演奏。`);
  }
  function startRehearsalAudition(seed: Grid) {
    const view = rehearsal.view;
    const rehearsalState = view.rehearsal;
    if (!rehearsalState || rehearsalState.phase !== 'locked') return;
    void playAudition(seed, rehearsalState.horizon, rehearsalState.lock.rule, rehearsalState.lock.voices, rehearsalState.lock.rhythm);
  }
  function beginReplay(selected: Performance) {
    transport.stop();
    stopAudition();
    if (selected.rehearsal) {
      const check = verifyMembership(selected);
      if (!check.ok) {
        archive.setStatus(`重放拒绝：${check.reason}。`);
        return;
      }
      archive.setStatus(`重放中 · ${rehearsalDigest(selected)}（已核实属于原排练集合）`);
    }
    replay.current = { take: selected, index: 0, saved: structuredClone(band.current.current) };
    setReplaying(true); setReplayIndex(0); transport.start();
  }
  return <main>
    <header className="page-header"><div className="brand-mark" aria-hidden="true"><span/><span/><span/><span/></div><div className="brand"><span className="eyebrow">CELLULAR BAND</span><h1>细胞自动机乐队</h1></div><p>让规则生长，让变化发声。</p><span className="studio-label">演奏工作台</span></header>
    <TransportBar running={transport.running} replaying={replaying} generation={band.generation} sound={sound} busy={busy} onPlay={() => { void play(); }} onStep={() => { tick(); }} onReset={reset} onSound={() => {
      const next = !sound;
      soundRef.current = next;
      setSound(next);
      if (!next) { audible.current = false; engine.current?.stop(); }
      else { void enableSound().then(ok => { if (soundRef.current) audible.current = ok; }); }
    }}/>
    <RehearsalPanel
      document={band.document}
      rehearsal={rehearsal.view.rehearsal}
      possibility={rehearsal.view.possibility}
      selected={rehearsal.view.selected}
      inspect={rehearsal.view.inspect}
      inspectCell={rehearsal.view.inspectCell}
      onInspectCell={index => rehearsal.toggleCell(index)}
      tool={rehearsal.view.tool}
      selection={rehearsal.view.selection}
      exactCount={rehearsal.view.exactCount}
      onExactCount={count => rehearsal.setExactCount(count)}
      episodes={rehearsal.view.episodes}
      reveal={rehearsal.view.reveal}
      status={rehearsal.view.status || audition}
      conflict={rehearsal.view.conflict}
      auditioning={audition}
      onOpen={mode => { rehearsal.open(band.document, mode); }}
      onClose={() => { rehearsal.close(); stopAudition(); }}
      onTool={tool => rehearsal.setTool(tool)}
      onHorizon={value => rehearsal.setHorizon(value)}
      onPaint={paintCondition}
      onToggle={revealCell}
      onLock={lockRehearsalNow}
      onUnlock={() => rehearsal.unlock()}
      onAddConstraint={(kind, count) => { rehearsal.addConstraint(kind, count); }}
      onRemoveConstraint={id => rehearsal.removeConstraint(id)}
      onSelectCandidate={hash => rehearsal.selectCandidate(hash)}
      onInspect={value => rehearsal.inspectGeneration(value)}
      onAudition={candidate => { setAuditionSeed(`${candidate.label} #${candidate.hash}`); startRehearsalAudition(candidate.seed); }}
      onLoad={candidate => loadCandidate(candidate)}
      onStopAudition={() => { stopAudition(); engine.current?.stop(); }}
      auditioningSeed={auditionSeedText}
      disabled={replaying}
    />
    <div className="workspace"><GridPanel grid={band.grid} size={band.document.size} generation={band.generation} events={band.events} disabled={replaying} onPaint={paint} onPattern={pattern}/><aside><RulesPanel rule={band.document.rule} disabled={replaying} onChange={rule => band.updateDocument({ ...band.current.current.document, rule })}/><MappingPanel voices={band.document.voices} notes={band.notes} disabled={replaying} onChange={voices => band.updateDocument({ ...band.current.current.document, voices })}/></aside></div>
    <RhythmPanel rhythm={band.document.rhythm} voices={band.document.voices} generation={band.generation} disabled={replaying} onChange={rhythm => band.updateDocument({ ...band.current.current.document, rhythm })}/>
    <RecordingPanel takes={archive.takes} recording={recording} frameCount={frameCount} replaying={replaying} replayIndex={replayIndex} status={archive.status} onRecord={() => {
      if (take.current) finishRecording();
      else {
        const state = rehearsal.view.rehearsal;
        const working = band.current.current;
        let snapshot = null;
        if (state && state.phase === 'locked') {
          const origin = state.origin;
          if (!origin) { archive.setStatus('排练缺少锁定快照，请重新锁定后再录制。'); return; }
          if (working.generation !== 0) {
            archive.setStatus('排练录制需从第 0 代开始：请先复位演奏区，再开始录制。');
            return;
          }
          const membership = satisfies(origin.initial, state.constraints, working.grid, band.document.size);
          if (membership) {
            archive.setStatus(`当前演奏区不属于排练集合，未开始录制：${membership}`);
            return;
          }
          const mismatch = lockMatches(state.lock, band.document);
          if (mismatch) { archive.setStatus(`未开始录制：${mismatch}。`); return; }
          snapshot = rehearsalSnapshot(origin.initial, state.constraints, state.horizon, state.lock.rule, state.lock.voices, state.lock.rhythm, working.grid, state.reveals);
        }
        take.current = createTake(band.document.size);
        band.attachSnapshot(snapshot);
        setRecording(true); setFrameCount(0);
        archive.setStatus(snapshot ? '录制中：将保存原始未知条件与最终选中的初态。' : '录制中，演奏或单步以写入每一代。');
      }
    }} onReplay={beginReplay} onExport={exportPerformance} onDelete={archive.remove} onImport={archive.importTake}/>
    <footer className="page-footer"><span>出生与消亡，都是一次演奏。</span><span className="mono">BAND / JDK–047</span></footer>
  </main>;
}
