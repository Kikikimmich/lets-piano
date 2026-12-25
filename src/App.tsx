import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, ArrowDownToLine, ArrowLeft, ArrowRight, AudioLines, BookOpen, Check, CheckCheck, ChevronDown, ChevronRight, CircleHelp, FileMusic, FilePlus2, FileText, Headphones, KeyboardMusic, LoaderCircle, Maximize2, Mic, Minus, Music2, Pause, Play, Plus, Repeat2, RotateCcw, Settings2, SlidersHorizontal, Sparkles, Upload, Usb, Volume2, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import ScoreView from './components/ScoreView';
import Piano from './components/Piano';
import { PianoAudio } from './lib/audio';
import type { PianoLoadState } from './lib/audio';
import { exerciseXml } from './lib/exercise';
import { matchGroup, noteName, parseScore, readMusicXml } from './lib/score';
import type { Score } from './lib/score';
import { ScoreTransport } from './lib/transport';
import { useMicrophone, useMidi } from './hooks/useInputs';
import type { InputNote } from './hooks/useInputs';

type LibraryItem = {id: string; title: string; subtitle: string; xml: string; added: string};
type Session = {date: string; title: string; correct: number; total: number};
type Notice = {title: string; detail?: string; error?: boolean};
const initialScore = parseScore(exerciseXml);
const initialItem: LibraryItem = {id: 'exercise', title: 'Morning, slowly.', subtitle: 'C 大调 · 五指练习', xml: exerciseXml, added: '内置练习'};
function stored<T,>(key: string, fallback: T): T { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } }
function Toggle({checked, onChange, label}: {checked: boolean; onChange: () => void; label: string}) { return <button className={`toggle ${checked ? 'on' : ''}`} role="switch" aria-checked={checked} aria-label={label} onClick={onChange}><span /></button>; }
function IconButton({icon: Icon, label, onClick, active = false, disabled = false}: {icon: LucideIcon; label: string; onClick: () => void; active?: boolean; disabled?: boolean}) { return <button className={`icon-btn ${active ? 'is-active' : ''}`} onClick={onClick} title={label} aria-label={label} disabled={disabled}><Icon size={17}/></button>; }

export default function App() {
  const [score, setScore] = useState<Score>(initialScore);
  const [library, setLibrary] = useState<LibraryItem[]>(() => stored('pno-library', [initialItem]));
  const [sessions, setSessions] = useState<Session[]>(() => stored('pno-sessions', []));
  const [page, setPage] = useState<'practice' | 'library' | 'history'>('practice');
  const [modal, setModal] = useState<'upload' | 'help' | 'settings' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [playing, setPlaying] = useState(false), [beat, setBeat] = useState(0), [tempo, setTempo] = useState(80);
  const [pianoState, setPianoState] = useState<PianoLoadState>({status:'idle', loaded:0, total:0});
  const [startingAudio, setStartingAudio] = useState(false);
  const playRequest = useRef(0), monitorRequest = useRef(0);
  const [follow, setFollow] = useState(true), [loop, setLoop] = useState(false), [metronome, setMetronome] = useState(false);
  const [mode, setMode] = useState<'listen' | 'practice'>('listen');
  const [hand, setHand] = useState<'both' | 'right' | 'left'>('both');
  const [volume, setVolume] = useState(.65), [zoom, setZoom] = useState(.85), [monitor, setMonitor] = useState(true);
  const [inputMode, setInputMode] = useState<'midi' | 'mic'>('midi');
  const [active, setActive] = useState(new Set<number>());
  const [latest, setLatest] = useState<InputNote | null>(null);
  const [feedback, setFeedback] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [hits, setHits] = useState(0), [attempts, setAttempts] = useState(0);
  const [engine, setEngine] = useState<boolean | null>(null), [uploading, setUploading] = useState(false), [uploadStatus, setUploadStatus] = useState('');
  const [dragOver, setDragOver] = useState(false), [pdfPreview, setPdfPreview] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null), workspace = useRef<HTMLDivElement>(null), dialog = useRef<HTMLElement>(null);
  const audio = useRef(new PianoAudio());
  const sequencer = useRef<ScoreTransport | null>(null);
  const groupIndex = useRef(0), recent = useRef(new Map<number, number>()), held = useRef(new Set<number>());
  const stats = useRef({hits: 0, attempts: 0}), transport = useRef({beat: 0, started: 0, startBeat: 0});
  const running = useRef(false), uploadedJob = useRef(0), saveSessionRef = useRef<() => void>(() => {});
  const [practiceStarted, setPracticeStarted] = useState(false);
  const state = useRef({score, follow, mode, hand, monitor, playing, tempo, loop, metronome, inputMode});
  state.current = {score, follow, mode, hand, monitor, playing, tempo, loop, metronome, inputMode};

  const notify = useCallback((title: string, detail?: string, error = false) => setNotice({title, detail, error}), []);
  useEffect(() => { if (!notice || notice.error) return; const t = setTimeout(() => setNotice(null), 5000); return () => clearTimeout(t); }, [notice]);
  useEffect(() => { fetch('/api/health').then(r => r.json()).then(d => setEngine(d.omr)).catch(() => setEngine(null)); }, [modal]);
  useEffect(() => { try { localStorage.setItem('pno-library', JSON.stringify(library)); } catch { notify('乐谱暂未保存', '浏览器存储空间不足，请导出 MusicXML 备份。', true); } }, [library, notify]);
  useEffect(() => { localStorage.setItem('pno-sessions', JSON.stringify(sessions)); }, [sessions]);
  useEffect(() => { audio.current.setVolume(volume); }, [volume]);
  useEffect(() => {
    const unsubscribe = audio.current.subscribe(setPianoState);
    void audio.current.preload().catch(() => { /* The sound status offers retry. */ });
    return unsubscribe;
  }, []);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = setTimeout(() => dialog.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus(), 0);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) { e.preventDefault(); setModal(null); }
      if (e.key !== 'Tab') return;
      const focusable = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select') || []);
      const first = focusable[0], last = focusable[focusable.length-1];
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { clearTimeout(timer); document.removeEventListener('keydown', key); previous?.focus(); };
  }, [modal, uploading]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') { e.preventDefault(); setModal('upload'); } };
    window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut);
  }, []);
  const groupAt = Math.max(0, score.groups.findLastIndex(g => g.beat <= beat + .001));
  const currentGroup = score.groups[groupAt];
  const expected = new Set(currentGroup?.notes.filter(n => hand === 'both' || n.hand === (hand === 'right' ? 1 : 2)).map(n => n.midi));
  const playbackActive = new Set(playing && mode === 'listen' ? score.notes.filter(n => n.beat <= beat && n.beat + n.duration > beat && (hand==='both' || n.hand===(hand==='right'?1:2))).map(n => n.midi) : []);
  const allActive = new Set([...active, ...playbackActive]);
  const durationSeconds = score.beats * 60 / tempo;
  const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const accuracy = attempts ? Math.round(hits / attempts * 100) : null;

  const saveSession = useCallback(() => {
    if (!stats.current.attempts) return;
    const s = {date: new Date().toISOString(), title: state.current.score.title, correct: stats.current.hits, total: stats.current.attempts};
    setSessions(prev => [s, ...prev].slice(0, 100));
    stats.current = {hits: 0, attempts: 0};
  }, []);
  saveSessionRef.current = saveSession;
  const pause = useCallback(() => {
    playRequest.current++; monitorRequest.current++; setStartingAudio(false);
    if (sequencer.current?.running) { sequencer.current.pause(); transport.current.beat=sequencer.current.beat; setBeat(sequencer.current.beat); }
    sequencer.current=null; running.current=false; setPlaying(false); audio.current.stopPlayback();
  }, []);
  const seek = useCallback((b: number) => {
    const target = Math.max(0, Math.min(state.current.score.beats, b));
    transport.current = {beat: target, startBeat: target, started: audio.current.now()};
    sequencer.current?.seek(target);
    groupIndex.current = Math.max(0, state.current.score.groups.findIndex(g => g.beat >= target - .001));
    setBeat(target); recent.current.clear(); setFeedback('idle');
  }, []);
  const reset = useCallback(() => { pause(); seek(0); saveSession(); setHits(0); setAttempts(0); setPracticeStarted(false); }, [pause, seek, saveSession]);
  const onNote = useCallback((note: InputNote) => {
    const s = state.current;
    if (note.source === 'midi' && s.inputMode !== 'midi') return;
    held.current.add(note.midi); setActive(new Set(held.current)); setLatest(note);
    if (s.monitor && note.source !== 'mic') {
      const request = monitorRequest.current;
      void audio.current.ready().then(() => {
        if (request === monitorRequest.current && held.current.has(note.midi) && state.current.monitor) audio.current.noteOn(note.midi, note.velocity);
      }).catch(() => notify('钢琴音色加载失败', '请刷新页面，或点击音色状态重试。', true));
    }
    if (s.mode !== 'practice' || !running.current) return;
    const group = s.score.groups[groupIndex.current];
    if (!group) return;
    const expectedNotes = group.notes.filter(n => s.hand === 'both' || n.hand === (s.hand === 'right' ? 1 : 2));
    const correct = expectedNotes.some(n => n.midi === note.midi);
    if (!correct || !recent.current.has(note.midi)) { stats.current.attempts++; setAttempts(a => a + 1); }
    if (correct) { if (!recent.current.has(note.midi)) { stats.current.hits++; setHits(h => h + 1); } setFeedback('correct'); }
    else setFeedback('wrong');
    recent.current.set(note.midi, performance.now());
    // A rolled chord may be slow, but released keys must never complete it later.
    const played = new Set([...recent.current.keys()].filter(n => held.current.has(n)));
    if (correct && s.follow && matchGroup(group, played, s.hand)) {
      recent.current.clear();
      let next = groupIndex.current + 1;
      while (next < s.score.groups.length && !s.score.groups[next].notes.some(n => s.hand === 'both' || n.hand === (s.hand === 'right' ? 1 : 2))) next++;
      if (next >= s.score.groups.length) {
        if (s.loop) { next = 0; }
        else {
          running.current = false; setPlaying(false); setBeat(s.score.beats); transport.current.beat = s.score.beats;
          saveSessionRef.current(); notify('这一遍，练习完成。', '你的练习结果已保存到练习记录。'); return;
        }
      }
      groupIndex.current = next;
      const b = s.score.groups[next].beat;
      transport.current = {beat: b, startBeat: b, started: audio.current.now()}; setBeat(b);
    }
  }, [notify]);
  const onOff = useCallback((midi: number, sustained = false) => { held.current.delete(midi); recent.current.delete(midi); setActive(new Set(held.current)); if (!sustained) audio.current.noteOff(midi); }, []);
  const keyboardDown = useCallback((midi: number) => onNote({midi, velocity: .7, cents: 0, source: 'keyboard'}), [onNote]);
  const midi = useMidi(onNote, onOff);
  const mic = useMicrophone(onNote, onOff);

  const play = useCallback(async () => {
    if (running.current) { pause(); return; }
    const request = ++playRequest.current;
    setStartingAudio(true);
    try { await audio.current.ready(); }
    catch { if (request === playRequest.current) notify('钢琴音色加载失败', '请检查连接后重试，并允许浏览器播放声音。', true); return; }
    finally { if (request === playRequest.current) setStartingAudio(false); }
    if (request !== playRequest.current) return;
    let b = transport.current.beat;
    if (b >= state.current.score.beats - .01) { seek(0); b = 0; setHits(0); setAttempts(0); }
    if (state.current.mode === 'practice') {
      let i = state.current.score.groups.findIndex(g => g.beat >= b - .001 && g.notes.some(n => state.current.hand === 'both' || n.hand === (state.current.hand === 'right' ? 1 : 2)));
      if (i < 0) i = 0;
      groupIndex.current = i; b = state.current.score.groups[i].beat; setBeat(b); setPracticeStarted(true);
    }
    transport.current = {beat: b, startBeat: b, started: audio.current.now()};
    if (state.current.mode==='listen' || !state.current.follow) {
      const player=new ScoreTransport(audio.current,state.current.score,state.current.tempo,state.current.hand,state.current.mode==='listen');
      player.loop=state.current.loop; player.metronome=state.current.metronome;
      sequencer.current=player; player.start(b);
    }
    running.current = true; setPlaying(true);
  }, [notify, pause, seek]);

  useEffect(() => {
    if (!playing) return;
    let frame=0, nextClick=0, pulse=0, clickTempo=0, clicking=false;
    const schedule=()=>{
      const player=sequencer.current;
      if (!running.current) return;
      if (!player) {
        const s=state.current;
        if (s.metronome!==clicking || s.tempo!==clickTempo) {
          audio.current.stopPlayback(); nextClick=audio.current.now()+.035; pulse=0; clicking=s.metronome; clickTempo=s.tempo;
        }
        if (clicking) {
          const bar=s.score.bars[s.score.groups[groupIndex.current]?.measure-1] || s.score.bars[0];
          const step=60/s.tempo*4/bar.beatType;
          if(nextClick<audio.current.now()) nextClick=audio.current.now()+.01;
          while(nextClick<audio.current.now()+.35) {audio.current.click(pulse%bar.beats===0,nextClick); nextClick+=step;pulse++;}
        }
        return;
      }
      player.loop=state.current.loop; player.metronome=state.current.metronome; player.pump();
      if (!player.running) { transport.current.beat=player.beat; setBeat(player.beat); running.current=false; setPlaying(false); if(state.current.mode==='practice') saveSessionRef.current(); }
    };
    const paint=()=>{
      if (!running.current) return;
      const player=sequencer.current;
      if (player) {
        const b=player.beat; transport.current.beat=b; setBeat(b);
        if(state.current.mode==='practice') groupIndex.current=Math.max(0,state.current.score.groups.findLastIndex(g=>g.beat<=b));
      }
      frame=requestAnimationFrame(paint);
    };
    const timer=setInterval(schedule,25); frame=requestAnimationFrame(paint);
    return ()=>{clearInterval(timer); cancelAnimationFrame(frame);};
  }, [playing]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement).matches('input,select,textarea,button') && !modal && page === 'practice') { e.preventDefault(); void play(); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [play, modal, page]);
  useEffect(() => () => { uploadedJob.current++; audio.current.stop(); }, []);

  const changeTempo = (t: number) => { const bpm=Math.max(30,Math.min(200,t)); sequencer.current?.setTempo(bpm); setTempo(bpm); };
  const loadScore = (xml: string, add = true, name?: string) => {
    const parsed = parseScore(xml);
    if (parsed.title === '未命名乐谱' && name) parsed.title = name.replace(/\.(pdf|xml|musicxml|mxl)$/i, '');
    reset(); setScore(parsed); setTempo(parsed.tempo); setPage('practice'); setModal(null); setPdfPreview(null);
    if (add) setLibrary(prev => [{id: crypto.randomUUID(), title: parsed.title === '未命名乐谱' && name ? name.replace(/\.[^.]+$/, '') : parsed.title, subtitle: `${parsed.measures} 小节 · ${parsed.time}`, xml, added: new Date().toLocaleDateString('zh-CN')}, ...prev].slice(0, 30));
  };
  const importFile = async (file?: File) => {
    if (!file || uploading) return;
    if (file.size > 20 * 1024 * 1024) { notify('文件太大', '请选择 20 MB 以内的文件。', true); return; }
    if (!/\.(pdf|musicxml|xml|mxl)$/i.test(file.name)) { notify('暂不支持这种格式', '请选择 PDF、MusicXML 或 MXL 文件。', true); return; }
    pause(); setUploading(true); setModal('upload'); setUploadStatus('正在读取乐谱…');
    const generation = ++uploadedJob.current;
    try {
      if (/\.pdf$/i.test(file.name)) {
        const {getDocument, GlobalWorkerOptions} = await import('pdfjs-dist');
        GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
        try {
          const loadingTask = getDocument({data: await file.arrayBuffer()});
          const pdf = await loadingTask.promise;
          const page = await pdf.getPage(1), viewport = page.getViewport({scale: .65});
          const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height;
          await page.render({canvas, viewport}).promise; setPdfPreview(canvas.toDataURL()); await loadingTask.destroy();
        } catch { /* The server validates the PDF and reports its recognition error. */ }
        setUploadStatus('正在上传 PDF，准备识别…');
        const data = new FormData(); data.append('score', file);
        const res = await fetch('/api/recognize', {method: 'POST', body: data});
        const job = await res.json(); if (!res.ok) throw new Error(job.error || '上传失败');
        const started = Date.now();
        while (generation === uploadedJob.current) {
          if (Date.now() - started > 360_000) throw new Error('识谱等待超时，请刷新后重试。');
          const statusRes = await fetch(`/api/jobs/${job.id}`);
          const status = await statusRes.json();
          if (!statusRes.ok || status.status === 'error') throw new Error(status.error || '识谱失败');
          setUploadStatus(status.progress || '识谱进行中…');
          if (status.status === 'done') {
            const result = await fetch(`/api/jobs/${job.id}/score`);
            if (!result.ok) throw new Error('无法获取识谱结果，请重新上传。');
            const xml = readMusicXml(await result.arrayBuffer(), status.filename);
            loadScore(xml, true, file.name); notify('PDF 已转换为可播放乐谱', status.warning || '机器识谱可能有误，请对照原谱检查音符与节奏。'); break;
          }
          await new Promise(resolve => setTimeout(resolve, 1200));
        }
      } else { loadScore(readMusicXml(await file.arrayBuffer(), file.name), true, file.name); notify('乐谱已导入', '现在可以试听，或连接 MIDI 键盘开始练习。'); }
    } catch (e) { if (generation === uploadedJob.current) notify('导入未完成', e instanceof Error ? e.message : '请检查文件后重试。', true); }
    finally { if (generation === uploadedJob.current) { setUploading(false); setUploadStatus(''); } if (fileInput.current) fileInput.current.value = ''; }
  };
  const download = (data: Blob, name: string) => { const url = URL.createObjectURL(data), link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  const exportMidi = async () => {
    const {Midi} = await import('@tonejs/midi');
    const out = new Midi(); out.header.setTempo(tempo);
    const track = out.addTrack(); track.instrument.number = 0;
    score.notes.filter(n => hand === 'both' || n.hand === (hand === 'right' ? 1 : 2)).forEach(n => track.addNote({midi: n.midi, time: n.beat * 60 / tempo, duration: n.duration * 60 / tempo, velocity: n.velocity}));
    download(new Blob([new Uint8Array(out.toArray())], {type: 'audio/midi'}), `${score.title}.mid`); notify('MIDI 已导出');
  };
  const switchInput = (input: 'midi' | 'mic') => { pause(); mic.stop(); held.current.clear(); setActive(new Set()); setInputMode(input); if (input === 'mic') { setHand('right'); notify('已切换麦克风单音模式', '建议佩戴耳机；麦克风适合单旋律练习，和弦请使用 MIDI。'); } };
  const changeMode = (m: 'listen' | 'practice') => { if (m === mode) return; pause(); saveSession(); setHits(0); setAttempts(0); setMode(m); setFeedback('idle'); recent.current.clear(); };
  const fullScreen = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await workspace.current?.requestFullscreen(); } catch { notify('此浏览器暂不支持全屏'); } };
  useEffect(() => { const handler = () => setFullscreen(!!document.fullscreenElement); document.addEventListener('fullscreenchange', handler); return () => document.removeEventListener('fullscreenchange', handler); }, []);

  return <div className="app-shell">
    <aside className="sidebar">
      <a href="#" className="brand" onClick={e => { e.preventDefault(); setPage('practice'); }}><span className="brand-symbol"><i/><i/><i/></span>P<span className="brand-amp">&</span>NO<span className="brand-dot">.</span></a>
      <div className="sidebar-caption">YOUR DAILY PIANO SPACE</div>
      <button className="new-score" onClick={() => setModal('upload')}><Plus size={17}/> 导入新乐谱 <span>⌘ I</span></button>
      <div className="nav-label">工作空间</div>
      <nav aria-label="主导航">
        {([{id:'practice', label:'练习工作台', icon:KeyboardMusic}, {id:'library', label:'我的乐谱', icon:BookOpen}, {id:'history', label:'练习记录', icon:Activity}] as const).map(item => <button key={item.id} className={`nav-item ${page === item.id ? 'selected' : ''}`} onClick={() => { if (item.id !== 'practice') pause(); setPage(item.id); }}><item.icon size={18}/>{item.label}{item.id === 'library' && <span>{library.length}</span>}{page === item.id && <i/>}</button>)}
      </nav>
      <div className="sidebar-divider"/>
      <div className="nav-label recent-label">最近打开 <span>—</span></div>
      <div className="recent-list">{library.slice(0,4).map(item => <button key={item.id} onClick={() => { try {loadScore(item.xml, false, item.title);} catch {notify('无法打开此乐谱', undefined, true);} }}><span className="tiny-score"><Music2 size={14}/></span><span>{item.title}<small>{item.subtitle}</small></span></button>)}</div>
      <div className="sidebar-bottom"><div className="daily-note"><span>ONE NOTE AT A TIME</span><p>慢慢来，<br/>让音乐发生。</p><div className="note-art"><span>♪</span><i/><i/><i/><i/><i/></div></div><button className="help-link" onClick={() => setModal('help')}><CircleHelp size={16}/> 使用指南 <ArrowRight size={15}/></button><div className="sidebar-footer"><span className="avatar">P</span><div>我的音乐空间<small>本地存储 · 自由练习</small></div><button aria-label="打开设置" onClick={() => setModal('settings')}><Settings2 size={17}/></button></div></div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div><span className="breadcrumb">我的工作空间</span><ChevronRight size={13}/><span>{page === 'practice' ? '练习工作台' : page === 'library' ? '我的乐谱' : '练习记录'}</span></div><div className="topbar-right"><span className="local-badge"><i/> 本地音乐空间</span><button onClick={() => setModal('help')} aria-label="帮助"><CircleHelp size={18}/></button><span className="topbar-avatar">P</span></div></header>
      <div className="page-content">
        <section className="page-heading"><div><div className="eyebrow">A LITTLE PRACTICE, EVERY DAY</div><h1>{page === 'practice' ? '让每一个音符，都有回应。' : page === 'library' ? '下一首，从这里开始。' : '每一次练习，都算数。'}</h1><p>{page === 'practice' ? '打开一份乐谱，连接你的钢琴。剩下的，交给音乐。' : page === 'library' ? '收藏你的乐谱，随时回到喜欢的旋律。' : '把小小的进步，留在这里。'}</p></div><button className="button outline import-top" onClick={() => setModal('upload')}><Upload size={16}/>导入乐谱<Plus size={14}/></button></section>

        {page === 'practice' && <>
          <div className="practice-layout" ref={workspace}>
            <section className={`score-panel ${fullscreen ? 'fullscreen-panel' : ''}`}>
              <div className="score-panel-header"><div className="score-file-icon"><FileMusic size={22}/></div><div className="score-file-info"><h2>{score.title} <span>练习谱</span></h2><p>{score.composer} <b>·</b> {score.measures} 小节 <b>·</b> {score.time}</p></div><div className="score-tools"><IconButton icon={ArrowDownToLine} label="导出 MIDI" onClick={() => void exportMidi()}/><IconButton icon={Maximize2} label="全屏乐谱" onClick={() => void fullScreen()}/></div></div>
              <div className="score-toolbar"><div className="mode-tabs"><button className={mode === 'listen' ? 'active' : ''} onClick={() => changeMode('listen')}><Headphones size={14}/>试听模式</button><button className={mode === 'practice' ? 'active' : ''} onClick={() => changeMode('practice')}><KeyboardMusic size={14}/>跟弹模式</button></div><div className="score-zoom"><IconButton icon={Minus} label="缩小乐谱" onClick={() => setZoom(z => Math.max(.5, +(z-.1).toFixed(2)))}/><span>{Math.round(zoom*100)}%</span><IconButton icon={Plus} label="放大乐谱" onClick={() => setZoom(z => Math.min(1.5, +(z+.1).toFixed(2)))}/></div></div>
              <div className="score-scroll"><div className="score-paper"><div className="sheet-heading"><span>PIANO STUDY / {score === initialScore ? '001' : String(score.measures).padStart(3, '0')}</span><h3>{score.title}</h3><p>{score.composer}</p></div><ScoreView score={score} beat={beat} zoom={zoom} follow={follow} onError={s => notify('乐谱显示遇到问题', s, true)}/><div className="sheet-footer"><span>P&NO STUDIO</span><span>{score.measures} MEASURES · {score.time}</span><span>01</span></div></div></div>
              <div className="score-progress"><span>{playing && mode === 'practice' && follow ? '等待你的下一个音符' : mode === 'listen' ? '跟随光标，听见乐谱' : '准备好后，按下开始'}</span><span>第 <strong>{Math.min(currentGroup.measure, score.measures)}</strong> / {score.measures} 小节</span></div>
              <div className="transport"><div className="transport-seek"><span>{formatTime(beat*60/tempo)}</span><input aria-label="播放进度" type="range" min="0" max={score.beats} step="0.01" value={beat} onChange={e => seek(+e.target.value)} style={{'--progress': `${beat/score.beats*100}%`} as React.CSSProperties}/><span>{formatTime(durationSeconds)}</span></div><div className="transport-controls"><div className="transport-left"><IconButton icon={Repeat2} label="循环播放" onClick={() => setLoop(!loop)} active={loop}/><IconButton icon={RotateCcw} label="从头开始" onClick={reset}/></div><div className="main-transport"><IconButton icon={ArrowLeft} label="上一小节" onClick={() => seek(score.groups.find(g => g.measure === Math.max(1,currentGroup.measure-1))?.beat || 0)}/><button className="play-button" disabled={startingAudio} aria-label={startingAudio ? '正在加载钢琴音色' : playing ? '暂停' : mode === 'listen' ? '播放乐谱' : '开始跟弹'} onClick={() => void play()}>{startingAudio ? <LoaderCircle size={20} className="spin"/> : playing ? <Pause size={20} fill="currentColor"/> : <Play size={20} fill="currentColor"/>}</button><IconButton icon={ArrowRight} label="下一小节" onClick={() => seek(score.groups.find(g => g.measure === currentGroup.measure+1)?.beat ?? score.beats)}/></div><div className="volume-control"><Volume2 size={16}/><input aria-label="播放音量" type="range" min="0" max="1" step=".01" value={volume} onChange={e => setVolume(+e.target.value)}/></div></div><span className="space-tip">SPACE <span>播放 / 暂停</span></span></div>
            </section>

            {!fullscreen && <aside className="practice-side">
              <section className="card input-card"><div className="card-heading"><h3>连接你的钢琴</h3><span className={`status-pill ${midi.connected && inputMode === 'midi' || mic.active ? 'online' : ''}`}><i/>{midi.connected && inputMode === 'midi' || mic.active ? '已连接' : '待连接'}</span></div><div className="input-tabs"><button className={inputMode === 'midi' ? 'active' : ''} onClick={() => switchInput('midi')}><Usb size={15}/>MIDI 设备</button><button className={inputMode === 'mic' ? 'active' : ''} onClick={() => switchInput('mic')}><Mic size={15}/>麦克风</button></div>
                <div className="device-illustration"><div className="device-cable"/><div className="mini-keyboard"><div/>{[0,1,3,4,5,7,8,10,11].map(n => <i key={n} style={{left: `${8+n*6.8}%`}}/>)}</div><span className={`device-dot ${midi.connected || mic.active ? 'connected' : ''}`}/></div>
                {inputMode === 'midi' ? <><p className="device-description">让你的琴键，与乐谱相连</p><p className="muted device-detail">使用 USB 连接 MIDI 键盘或数码钢琴</p>{midi.devices.length > 0 && <div className="select-wrap"><select aria-label="选择 MIDI 设备" value={midi.selected} onChange={e => midi.select(e.target.value)}>{midi.devices.map(d => <option value={d.id} key={d.id}>{d.name}</option>)}</select><ChevronDown size={13}/></div>}<button className={`button connect-button ${midi.connected ? 'connected-button' : ''}`} onClick={() => void midi.connect()}>{midi.connected ? <CheckCheck size={15}/> : <Usb size={15}/>} {midi.connected ? '设备已就绪 · 重新检测' : '连接 MIDI 设备'}{!midi.connected && <ArrowRight size={14}/>}</button>{midi.error && <p className="inline-error">{midi.error}</p>}<div className="compatibility"><i/>支持 Chrome / Edge 浏览器</div></> : <><p className="device-description">听见你弹下的每一个音</p><p className="muted device-detail">单音音高检测 · 建议佩戴耳机</p><button className="button connect-button" onClick={() => mic.active ? mic.stop() : void mic.start()}><Mic size={15}/>{mic.active ? '关闭麦克风' : '开启麦克风'}</button>{mic.error && <p className="inline-error">{mic.error}</p>}<div className="compatibility"><i/>麦克风仅支持单音，和弦请用 MIDI</div></>}
              </section>

              <section className="card settings-card"><div className="card-heading"><h3>练习设置</h3><SlidersHorizontal size={16}/></div><div className="tempo-label"><span>练习速度</span><div><button aria-label="减慢速度" onClick={() => changeTempo(tempo-5)}><Minus size={12}/></button><strong>{tempo}</strong><small>BPM</small><button aria-label="加快速度" onClick={() => changeTempo(tempo+5)}><Plus size={12}/></button></div></div><input className="tempo-range" aria-label="练习速度" type="range" min="30" max="200" value={tempo} onChange={e => changeTempo(+e.target.value)}/><div className="tempo-ticks"><span>Largo</span><span>Andante</span><span>Allegro</span></div><div className="setting-divider"/><div className="setting-row"><span>乐谱自动跟进 <span className="tiny-info" title="跟弹模式下，弹对当前音符或和弦才前进，跟弹速度由你决定；BPM 用于试听和定速练习。">i</span></span><Toggle label="乐谱自动跟进" checked={follow} onChange={() => { pause(); setFollow(!follow); }}/></div><div className="setting-row"><span>节拍器</span><Toggle label="节拍器" checked={metronome} onChange={() => setMetronome(!metronome)}/></div><div className="setting-row hand-row"><span>练习声部</span><div className="hand-tabs">{([{id:'both',label:'双手'},{id:'right',label:'右手'},{id:'left',label:'左手'}] as const).map(h => <button className={hand === h.id ? 'active' : ''} key={h.id} onClick={() => {pause(); setHand(h.id); recent.current.clear();}}>{h.label}</button>)}</div></div></section>

              <section className="card feedback-card"><div className="card-heading"><h3>实时反馈</h3><span className={`live-indicator ${active.size ? 'receiving' : ''}`}><i/>LIVE</span></div><div className={`pitch-display ${feedback}`}><AudioLines size={23}/><strong>{inputMode === 'mic' && mic.pitch ? noteName(mic.pitch.midi) : latest ? noteName(latest.midi) : '—'}</strong><span>{inputMode === 'mic' && mic.pitch ? `${mic.pitch.cents > 0 ? '+' : ''}${mic.pitch.cents} cents · A4 = 440 Hz` : latest ? latest.source === 'midi' ? 'MIDI 精确音高' : '屏幕 / 电脑键盘输入' : '等待琴键输入'}</span></div><div className="feedback-stats"><div><span>音符准确率</span><strong>{accuracy === null ? '—' : `${accuracy}`}<small>{accuracy === null ? '' : '%'}</small></strong></div><div><span>正确音符</span><strong>{hits}<small> / {attempts}</small></strong></div></div><div className={`feedback-message ${feedback}`}>{feedback === 'correct' ? <><Check size={13}/>弹得很好，继续下一个音符</> : feedback === 'wrong' ? <><Music2 size={13}/>再试试亮起的琴键</> : <><span className="little-dot"/>切换跟弹模式，记录你的每个音符</>}</div></section>
            </aside>}
          </div>

          <section className="keyboard-panel"><div className="keyboard-heading"><div><KeyboardMusic size={18}/><h3>你的琴键</h3><span>弹奏，从这里开始</span></div><div className="keyboard-legend"><button className={`piano-sound-status ${pianoState.status}`} aria-label={pianoState.status === 'error' ? '重新加载钢琴音色' : '钢琴音色状态'} disabled={pianoState.status !== 'error'} onClick={() => void audio.current.preload().catch(() => notify('钢琴音色加载失败', '请检查连接后重试。', true))}>{pianoState.status === 'loading' ? <LoaderCircle size={12} className="spin"/> : <Music2 size={12}/>}<span>{pianoState.status === 'ready' ? 'Steinway 大钢琴' : pianoState.status === 'error' ? '音色加载失败 · 重试' : `钢琴音色加载中 ${pianoState.total ? Math.round(pianoState.loaded / pianoState.total * 100) : 0}%`}</span></button><span><i className="legend-expected"/>待弹音符</span><span><i className="legend-playing"/>正在弹奏</span><button onClick={() => setMonitor(!monitor)} className={!monitor ? 'muted-monitor' : ''}><Volume2 size={14}/>{monitor ? '监听已开启' : '监听已关闭'}</button></div></div><Piano enabled={!modal} active={allActive} expected={mode === 'practice' ? expected : new Set()} onDown={keyboardDown} onUp={onOff}/><div className="keyboard-footer"><span><span className="keyboard-shortcut">A</span> — <span className="keyboard-shortcut">L</span> 也可以使用电脑键盘试弹</span><span>中央 C <i/> C4</span><span>{practiceStarted && playing ? '专注当下，慢慢弹。' : 'MUSIC STARTS WITH YOU.'}</span></div></section>
          <footer className="page-footer"><span><span className="footer-dot"/> 给练习一点时间，音乐会给你答案。</span><span>POWERED BY OPEN SOURCE <b>↗</b></span></footer>
        </>}

        {page === 'library' && <section className="library-section"><div className="section-heading"><h2>我的乐谱 <span>{library.length}</span></h2><span>保存在当前浏览器</span></div><div className="library-grid"><button className="library-add" onClick={() => setModal('upload')}><Plus size={30}/><strong>添加一份新乐谱</strong><span>PDF / MusicXML / MXL</span></button>{library.map(item => <article className="library-card" key={item.id}><button className="library-cover" onClick={() => loadScore(item.xml, false, item.title)}><FileMusic size={36}/><div className="cover-staves">𝄞 ─────────<br/> ─────────<br/>𝄢 ─────────</div><span>打开练习 <ArrowRight size={15}/></span></button><div className="library-card-info"><h3>{item.title}</h3><p>{item.subtitle}</p><div><span>{item.added}</span>{item.id !== 'exercise' && <button aria-label={`移除 ${item.title}`} onClick={() => setLibrary(items => items.filter(i => i.id !== item.id))}><X size={15}/></button>}</div></div></article>)}</div></section>}
        {page === 'history' && <section className="history-section"><div className="history-summary"><div><span>累计练习</span><strong>{sessions.length}<small>次</small></strong></div><div><span>正确音符</span><strong>{sessions.reduce((a,s) => a+s.correct, 0)}<small>个</small></strong></div><div><span>平均准确率</span><strong>{sessions.length ? Math.round(sessions.reduce((a,s) => a+s.correct,0) / sessions.reduce((a,s) => a+s.total,0) * 100) : '—'}<small>%</small></strong></div></div>{sessions.length ? <div className="history-list">{sessions.map((s,i) => <div key={`${s.date}-${i}`}><span className="history-icon"><Music2 size={20}/></span><div><h3>{s.title}</h3><p>{new Date(s.date).toLocaleString('zh-CN')}</p></div><span>{s.correct} / {s.total} 音符</span><strong>{Math.round(s.correct/s.total*100)}%</strong></div>)}</div> : <div className="empty-state"><Activity size={42}/><h2>你的第一步，就从今天开始。</h2><p>进入跟弹模式完成一次练习，或点击重置保存当前记录。</p><button className="button primary" onClick={() => setPage('practice')}>去练习 <ArrowRight size={15}/></button></div>}</section>}
      </div>
    </main>

    <input ref={fileInput} type="file" accept=".pdf,.xml,.musicxml,.mxl" hidden onChange={e => void importFile(e.target.files?.[0])}/>
    {notice && <div className={`toast ${notice.error ? 'error' : ''}`} role={notice.error ? 'alert' : 'status'}><span className="toast-icon">{notice.error ? <CircleHelp size={19}/> : <Check size={19}/>}</span><div><strong>{notice.title}</strong>{notice.detail && <p>{notice.detail}</p>}</div><button aria-label="关闭提示" onClick={() => setNotice(null)}><X size={16}/></button></div>}
    {modal && <div className="modal-backdrop" onMouseDown={e => {if (e.target === e.currentTarget && !uploading) setModal(null);}}><section ref={dialog} className={`modal ${modal === 'help' ? 'help-modal' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close icon-btn" aria-label="关闭窗口" disabled={uploading} onClick={() => setModal(null)}><X size={20}/></button>
      {modal === 'upload' && <><div className="modal-eyebrow">BRING YOUR OWN MUSIC</div><h2 id="modal-title">下一首，想弹什么？</h2><p className="modal-description">导入你的钢琴谱，让纸上的音符响起来。</p><div className={`dropzone ${dragOver ? 'drag-over' : ''} ${uploading ? 'processing' : ''}`} onDragOver={e => {e.preventDefault(); setDragOver(true);}} onDragLeave={() => setDragOver(false)} onDrop={e => {e.preventDefault(); setDragOver(false); void importFile(e.dataTransfer.files[0]);}}>{uploading ? <><LoaderCircle size={34} className="spin"/><strong>{uploadStatus}</strong><p>识谱需要一点时间，请保持页面打开</p>{pdfPreview && <img className="pdf-thumbnail" src={pdfPreview} alt="上传的 PDF 首页预览"/>}</> : <><div className="upload-file-icon"><FilePlus2 size={32}/></div><strong>将乐谱拖放到这里</strong><p>PDF、MusicXML 或 MXL · 最大 20 MB</p><button className="button primary" onClick={() => fileInput.current?.click()}><Upload size={16}/>选择文件</button></>}</div><div className="upload-notes"><p><FileText size={16}/><span><strong>PDF 自动识谱</strong>适合清晰的印刷谱；扫描质量会影响识别结果。</span></p><p><FileMusic size={16}/><span><strong>MusicXML 直接打开</strong>支持 MuseScore、Finale 等软件导出的乐谱。</span></p></div><div className={`engine-status ${engine ? 'ready' : ''}`}><i/>{engine === null ? '识谱服务未连接，请确认后端已启动' : engine ? 'Audiveris 识谱引擎已就绪 · 文件在本地处理' : 'PDF 引擎未安装 · 运行 npm run setup:omr 完成配置'}</div></>}
      {modal === 'help' && <><div className="modal-eyebrow">MAKE YOURSELF AT HOME</div><h2 id="modal-title">属于你的练习节奏。</h2><p className="modal-description">从一份乐谱，到一段音乐，只要三步。</p><div className="help-steps"><div><span>01</span><div><h3>打开乐谱，先听一听</h3><p>导入你拥有的 PDF，自动识别为音符；或直接打开 MusicXML / MXL。点击播放，也可以导出 MIDI。</p></div></div><div><span>02</span><div><h3>连接琴键，开始跟弹</h3><p>使用 Chrome / Edge，通过 USB 连接钢琴并授权 MIDI。没有设备？用屏幕琴键，或电脑键盘 A–L 试弹。</p></div></div><div><span>03</span><div><h3>弹对一个音，再前进一步</h3><p>切换跟弹模式并点击开始。自动跟进会等待正确音符；和弦需同时按住目标音，可逐键按下；松开后不再计入当前和弦。麦克风只识别单音，建议练习右手旋律。</p></div></div></div><div className="help-footnote"><Sparkles size={18}/><p>内置内容为基础五指练习。PDF 识谱可能有误；反复记号暂按书面顺序播放，复杂节奏请核对转换结果。</p></div><button className="button primary wide" onClick={() => setModal(null)}>开始我的练习 <ArrowRight size={16}/></button><div className="open-source-links">基于 <a href="https://github.com/opensheetmusicdisplay/opensheetmusicdisplay" target="_blank" rel="noreferrer">OSMD</a> · <a href="https://github.com/Audiveris/audiveris" target="_blank" rel="noreferrer">Audiveris</a> · <a href="https://github.com/ianprime0509/pitchy" target="_blank" rel="noreferrer">Pitchy</a> 构建</div></>}
      {modal === 'settings' && <><div className="modal-eyebrow">YOUR SPACE, YOUR WAY</div><h2 id="modal-title">音乐空间设置</h2><p className="modal-description">所有乐谱和练习记录都保存在当前浏览器。</p><div className="setting-row"><span>琴键声音监听</span><Toggle label="琴键声音监听" checked={monitor} onChange={() => setMonitor(!monitor)}/></div><div className="setting-row"><span>播放音量</span><input aria-label="设置播放音量" type="range" min="0" max="1" step=".01" value={volume} onChange={e => setVolume(+e.target.value)}/></div><div className="settings-export"><FileMusic size={22}/><div><strong>备份当前乐谱</strong><p>导出 MusicXML，保留可编辑的音符。</p></div><button className="button outline" onClick={() => download(new Blob([score.xml], {type:'application/xml'}), `${score.title}.musicxml`)}>导出</button></div><div className="engine-status"><i/>音频基准 A4 = 440 Hz · MIDI 支持延音踏板</div></>}
    </section></div>}
  </div>;
}
