export class PianoAudio {
  context: AudioContext | null = null;
  master: GainNode | null = null;
  voices = new Map<number, { gain: GainNode; oscillators: OscillatorNode[] }>();
  volume = .65;

  async ready() {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.volume * .28;
      const compressor = this.context.createDynamicsCompressor();
      this.master.connect(compressor); compressor.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') await this.context.resume();
  }
  setVolume(v: number) { this.volume = v; if (this.master && this.context) this.master.gain.setTargetAtTime(v * .28, this.context.currentTime, .03); }
  noteOn(midi: number, velocity = .7, duration?: number) {
    if (!this.context || !this.master) return;
    this.noteOff(midi);
    const ctx = this.context, now = ctx.currentTime;
    const gain = ctx.createGain(); gain.connect(this.master);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(velocity * .65, now + .008);
    gain.gain.exponentialRampToValueAtTime(.001, now + 3.5);
    const oscillators = [1,2,3,4,6].map((harmonic, i) => {
      const osc = ctx.createOscillator(), partial = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 440 * 2 ** ((midi - 69) / 12) * harmonic;
      partial.gain.value = [1,.3,.11,.06,.025][i];
      osc.connect(partial); partial.connect(gain); osc.start(now);
      osc.stop(now + Math.min(duration ?? 3.5, 3.5) + .25);
      return osc;
    });
    const voice = {gain, oscillators}; this.voices.set(midi, voice);
    if (duration !== undefined) {
      const end = now + Math.max(.08, duration);
      gain.gain.cancelScheduledValues(end);
      gain.gain.setTargetAtTime(.0001, end, .08);
    }
    oscillators[0].onended = () => { gain.disconnect(); if (this.voices.get(midi) === voice) this.voices.delete(midi); };
  }
  noteOff(midi: number) {
    const voice = this.voices.get(midi);
    if (!voice || !this.context) return;
    const now = this.context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(.0001, now, .045);
    voice.oscillators.forEach(o => { try { o.stop(now + .2); } catch { /* already released */ } });
    this.voices.delete(midi);
  }
  stop() { [...this.voices.keys()].forEach(n => this.noteOff(n)); }
  click(accent: boolean) {
    if (!this.context || !this.master) return;
    const osc = this.context.createOscillator(), gain = this.context.createGain(), now = this.context.currentTime;
    osc.frequency.value = accent ? 1200 : 850; gain.gain.setValueAtTime(.2, now); gain.gain.exponentialRampToValueAtTime(.001, now + .05);
    osc.connect(gain); gain.connect(this.master); osc.start(); osc.stop(now + .06);
  }
}
