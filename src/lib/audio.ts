import { Sampler } from 'smplr';
import type { NoteHandle } from 'smplr';
import { pianoPreset } from './piano-preset';
import type { ScoreNote } from './score';

export type PianoLoadState = { status: 'idle' | 'loading' | 'ready' | 'error'; loaded: number; total: number };
export class PianoAudio {
  context: AudioContext | null = null;
  master: GainNode | null = null;
  volume = .65;
  private piano: Sampler | null = null;
  private loading: Promise<void> | null = null;
  private state: PianoLoadState = {status: 'idle', loaded: 0, total: 0};
  private listeners = new Set<(state: PianoLoadState) => void>();
  private playback = new Map<number, NoteHandle>();
  private clicks = new Set<OscillatorNode>();
  private nextVoice = 0;

  subscribe(listener: (state: PianoLoadState) => void) {
    this.listeners.add(listener); listener(this.state);
    return () => { this.listeners.delete(listener); };
  }
  private update(state: PianoLoadState) { this.state = state; this.listeners.forEach(fn => fn(state)); }
  private initialize() {
    if (this.context) return;
    this.context = new AudioContext({latencyHint: 'interactive'});
    this.master = this.context.createGain();
    this.master.gain.value = this.volume * .8;
    const compressor = this.context.createDynamicsCompressor();
    compressor.threshold.value = -8; compressor.knee.value = 12; compressor.ratio.value = 4;
    this.master.connect(compressor); compressor.connect(this.context.destination);
  }
  preload(): Promise<void> {
    if (this.state.status === 'ready') return Promise.resolve();
    if (this.loading) return this.loading;
    try {
      this.initialize();
      this.update({status:'loading', loaded:0, total:0});
      const piano = Sampler(this.context!, {
        preset: pianoPreset, destination: this.master!, volume: 110, maxVoices: 96,
        storage: {fetch: async url => {
          const response = await fetch(url, {signal: AbortSignal.timeout(20_000)});
          if (!response.ok) throw new Error(`Piano sample unavailable (${response.status})`);
          if(!response.headers.get('content-type')?.startsWith('audio/')) throw new Error('Expected a piano audio file');
          return response;
        }},
        onLoadProgress: ({loaded,total}) => {if(this.piano===piano)this.update({status:'loading', loaded,total});},
      });
      this.piano = piano;
      this.loading = piano.ready.then(async () => {
        // smplr can omit undecodable files without rejecting ready; require the full bank.
        const buffers = await piano.loader.load(pianoPreset);
        const expected = new Set(pianoPreset.groups.flatMap(g => g.regions.map(r => r.sample))).size;
        if (buffers.size !== expected) throw new Error('Piano sample decoding incomplete');
        this.update({...this.state, status:'ready'});
      }).catch(error => {
        piano.dispose(); this.piano = null; this.loading = null;
        this.update({...this.state, status:'error'});
        throw error;
      });
      return this.loading;
    } catch (error) { this.update({...this.state, status:'error'}); return Promise.reject(error); }
  }
  async ready() {
    this.initialize();
    // Resume during the user gesture, before waiting for sample downloads.
    const resumed = this.context!.state === 'suspended' ? this.context!.resume() : Promise.resolve();
    await Promise.all([resumed, this.preload()]);
  }
  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.context) this.master.gain.setTargetAtTime(this.volume * .8, this.context.currentTime, .03);
  }
  noteOn(midi: number, velocity = .7, duration?: number) {
    if (!this.piano || this.state.status !== 'ready') return;
    this.noteOff(midi);
    this.piano.start({note:midi, stopId:`live:${midi}`, velocity:Math.max(1,Math.min(127, Math.round(velocity*127))), duration:duration === undefined ? undefined : Math.max(.04,duration)});
  }
  noteOff(midi: number) { this.piano?.stop({stopId:`live:${midi}`}); }
  now() { return this.context?.currentTime ?? 0; }
  schedule(note: ScoreNote, time: number, duration: number) {
    if (!this.piano || this.state.status!=='ready') return;
    const id=++this.nextVoice;
    const handle=this.piano.start({note:note.midi, velocity:Math.round(note.velocity*127),time,duration,stopId:`score:${id}`,onEnded:()=>this.playback.delete(id)});
    this.playback.set(id,handle);
  }
  stopPlayback() {
    this.playback.forEach(handle=>handle()); this.playback.clear();
    this.clicks.forEach(osc=>{try {osc.stop();} catch { /* already ended */ }}); this.clicks.clear();
  }
  stop() { this.stopPlayback(); this.piano?.stop(); }
  click(accent: boolean, time = this.now()) {
    if (!this.context || !this.master) return;
    const osc = this.context.createOscillator(), gain = this.context.createGain(), now = Math.max(time,this.context.currentTime);
    osc.frequency.value = accent ? 1200 : 850; gain.gain.setValueAtTime(.12, now); gain.gain.exponentialRampToValueAtTime(.001, now + .05);
    osc.connect(gain); gain.connect(this.master); osc.start(now); osc.stop(now + .06); this.clicks.add(osc);
    osc.onended = () => { this.clicks.delete(osc); osc.disconnect(); gain.disconnect(); };
  }
}
