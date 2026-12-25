import type { Score, ScoreNote } from './score';

export type PracticeHand = 'both' | 'right' | 'left';
export interface TransportAudio {
  now(): number;
  schedule(note: ScoreNote, time: number, duration: number): void;
  click(accent: boolean, time: number): void;
  stopPlayback(): void;
}

// Animation frames only paint the cursor. Notes use native audio timestamps.
export class ScoreTransport {
  running = false;
  private looping = false;
  private clicking = false;
  private score: Score;
  private tempo: number;
  private originBeat = 0;
  private originTime = 0;
  private pausedBeat = 0;
  private notes: ScoreNote[] = [];
  private pulses: {beat: number; accent: boolean}[] = [];
  private noteIndex = 0;
  private pulseIndex = 0;
  private noteCycle = 0;
  private pulseCycle = 0;

  constructor(private audio: TransportAudio, score: Score, tempo: number, hand: PracticeHand = 'both', private audible = true) {
    this.score = score; this.tempo = tempo;
    const unisons = new Map<string, ScoreNote>();
    for (const n of score.notes) {
      if (hand !== 'both' && n.hand !== (hand === 'right' ? 1 : 2)) continue;
      const key = `${n.beat.toFixed(6)}:${n.midi}`, previous = unisons.get(key);
      if (previous) { previous.duration = Math.max(previous.duration,n.duration); previous.velocity = Math.max(previous.velocity,n.velocity); }
      else unisons.set(key,{...n});
    }
    this.notes = [...unisons.values()].sort((a,b) => a.beat-b.beat || a.midi-b.midi);
    for (const bar of score.bars) {
      const unit = 4/bar.beatType;
      for (let offset=0; offset<bar.length-.0001; offset+=unit) this.pulses.push({beat:bar.beat+offset,accent:offset===0});
    }
  }
  get loop() {return this.looping;}
  set loop(value:boolean) {if(value===this.looping)return;const b=this.beat;this.looping=value;if(this.running)this.start(b);}
  get metronome() {return this.clicking;}
  set metronome(value:boolean) {if(value===this.clicking)return;const b=this.beat;this.clicking=value;if(this.running)this.start(b);}
  get beat() {
    if (!this.running) return this.pausedBeat;
    const absolute = this.originBeat + Math.max(0,this.audio.now()-this.originTime)*this.tempo/60;
    return this.loop ? absolute % this.score.beats : Math.min(absolute,this.score.beats);
  }
  start(beat = this.pausedBeat) {
    this.audio.stopPlayback();
    this.originBeat = Math.max(0,Math.min(beat,this.score.beats));
    this.originTime = this.audio.now()+.035;
    this.noteIndex = Math.max(0,this.notes.findIndex(n => n.beat+n.duration>this.originBeat+.00001));
    if (!this.notes.some(n => n.beat+n.duration>this.originBeat+.00001)) this.noteIndex = this.notes.length;
    this.pulseIndex = this.pulses.findIndex(p => p.beat>=this.originBeat-.00001);
    if (this.pulseIndex<0) this.pulseIndex=this.pulses.length;
    this.noteCycle=0; this.pulseCycle=0; this.running=true; this.pump();
  }
  pause() { this.pausedBeat=this.beat; this.running=false; this.audio.stopPlayback(); }
  seek(beat: number) { this.pausedBeat=beat; if (this.running) this.start(beat); else this.audio.stopPlayback(); }
  setTempo(tempo: number) {
    const beat=this.beat;
    this.tempo=tempo; this.pausedBeat=beat;
    if (this.running) this.start(beat);
  }
  private time(beat: number) { return this.originTime+(beat-this.originBeat)*60/this.tempo; }
  pump() {
    if (!this.running) return;
    const now=this.audio.now(), horizon=now+.35;
    // Schedule all chord members at exactly the same audio timestamp.
    if (this.audible && this.notes.length) while (true) {
      if (this.noteIndex>=this.notes.length) { if (!this.loop) break; this.noteIndex=0; this.noteCycle++; }
      const note=this.notes[this.noteIndex];
      const onset=note.beat+this.noteCycle*this.score.beats;
      const time=this.time(Math.max(onset,this.originBeat));
      if (time>horizon) break;
      this.noteIndex++;
      const end=this.time(onset+note.duration);
      // A stalled tab must not burst a backlog of already expired notes.
      const start=Math.max(time,now+.002);
      if (end>start+.005) this.audio.schedule(note,start,end-start);
    }
    while (this.pulses.length) {
      if (this.pulseIndex>=this.pulses.length) { if (!this.loop) break; this.pulseIndex=0; this.pulseCycle++; }
      const p=this.pulses[this.pulseIndex];
      const time=this.time(p.beat+this.pulseCycle*this.score.beats);
      if (time>horizon) break;
      this.pulseIndex++;
      if (this.metronome && time>=now-.01) this.audio.click(p.accent,Math.max(time,now+.002));
    }
    if (!this.loop && this.audio.now()>=this.time(this.score.beats)) {
      this.pausedBeat=this.score.beats; this.running=false;
    }
  }
}
