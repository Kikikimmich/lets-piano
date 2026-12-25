import { useCallback, useEffect, useRef, useState } from 'react';
import { PitchDetector } from 'pitchy';

export type InputNote = { midi: number; velocity: number; cents: number; source: 'midi' | 'mic' | 'keyboard' };
export function useMidi(onNote: (note: InputNote) => void, onOff: (midi: number, sustained?: boolean) => void) {
  const [devices, setDevices] = useState<{id: string; name: string}[]>([]);
  const [selected, setSelected] = useState('');
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const access = useRef<MIDIAccess | null>(null);
  const callbacks = useRef({onNote, onOff}); callbacks.current = {onNote, onOff};
  const selectRef = useRef('');
  const boundInput = useRef<MIDIInput | null>(null);
  const held = useRef(new Set<number>());
  const sustained = useRef(new Set<number>());
  const pedal = useRef(false);
  const release = useCallback(() => {
    new Set([...held.current, ...sustained.current]).forEach(n => callbacks.current.onOff(n));
    held.current.clear(); sustained.current.clear(); pedal.current = false;
  }, []);
  const bind = useCallback((id: string) => {
    const next=access.current?.inputs.get(id) || null;
    if (next===boundInput.current && id===selectRef.current) return;
    release();
    boundInput.current=next;
    access.current?.inputs.forEach(input => {
      input.onmidimessage = input.id === id ? event => {
        const [command, key, velocity] = event.data || [];
        const type = command & 0xf0;
        if (type === 0x90 && velocity > 0) {
          held.current.add(key); sustained.current.delete(key);
          callbacks.current.onNote({midi: key, velocity: velocity / 127, cents: 0, source: 'midi'});
        } else if (type === 0x80 || (type === 0x90 && velocity === 0)) {
          held.current.delete(key);
          if (pedal.current) sustained.current.add(key);
          callbacks.current.onOff(key,pedal.current);
        } else if (type === 0xb0 && key === 64) {
          pedal.current = velocity >= 64;
          if (!pedal.current) { sustained.current.forEach(n => callbacks.current.onOff(n)); sustained.current.clear(); }
        } else if (type === 0xb0 && (key===120 || key===123)) {
          release();
        } else if (type === 0xb0 && key===121) {
          pedal.current=false; sustained.current.forEach(n=>callbacks.current.onOff(n)); sustained.current.clear();
        }
      } : null;
    });
    selectRef.current = id; setSelected(id); setConnected(!!id);
  }, [release]);
  const refresh = useCallback(() => {
    const list = [...(access.current?.inputs.values() || [])].filter(d => d.state === 'connected').map(d => ({id: d.id, name: d.name || 'MIDI 键盘'}));
    setDevices(list);
    if (list.length) setError('');
    const id = list.some(d => d.id === selectRef.current) ? selectRef.current : list[0]?.id || '';
    bind(id);
  }, [bind]);
  const connect = useCallback(async () => {
    setError('');
    if (!navigator.requestMIDIAccess) { setError('当前浏览器不支持 Web MIDI，请使用 Chrome 或 Edge。'); return; }
    try {
      access.current = await navigator.requestMIDIAccess({sysex: false});
      access.current.onstatechange = refresh; refresh();
      if (![...access.current.inputs.values()].length) setError('尚未发现设备。连接 USB MIDI 键盘后会自动检测。');
    } catch { setError('MIDI 访问未获授权，请在浏览器网站权限中允许 MIDI。'); }
  }, [refresh]);
  useEffect(() => () => { release(); if (access.current) { access.current.onstatechange = null; access.current.inputs.forEach(d => { d.onmidimessage = null; }); } }, [release]);
  return { devices, selected, connected, error, connect, select: bind };
}

export function useMicrophone(onNote: (note: InputNote) => void, onOff: (midi: number) => void) {
  const [active, setActive] = useState(false), [error, setError] = useState('');
  const [pitch, setPitch] = useState<{midi: number; cents: number; clarity: number} | null>(null);
  const resources = useRef<{stream: MediaStream; context: AudioContext; frame: number} | null>(null);
  const current = useRef<number | null>(null), starting = useRef(false), cancelled = useRef(false);
  const callbacks = useRef({onNote, onOff}); callbacks.current = {onNote, onOff};
  const stop = useCallback(() => {
    cancelled.current = true;
    const r = resources.current;
    if (r) { cancelAnimationFrame(r.frame); r.stream.getTracks().forEach(t => t.stop()); void r.context.close(); }
    resources.current = null;
    if (current.current !== null) callbacks.current.onOff(current.current);
    current.current = null; setActive(false); setPitch(null);
  }, []);
  const start = useCallback(async () => {
    if (starting.current || resources.current) return;
    starting.current = true; cancelled.current = false; setError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('麦克风需要 localhost 或 HTTPS 安全连接。');
      const stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false}});
      if (cancelled.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const context = new AudioContext(); await context.resume();
      const analyser = context.createAnalyser(); analyser.fftSize = 4096;
      context.createMediaStreamSource(stream).connect(analyser);
      const detector = PitchDetector.forFloat32Array(analyser.fftSize), input = new Float32Array(analyser.fftSize);
      const resource = {stream, context, frame: 0}; resources.current = resource;
      let candidate = -1, stable = 0, silence = 0;
      const tick = () => {
        if (resources.current !== resource) return;
        analyser.getFloatTimeDomainData(input);
        const rms = Math.sqrt(input.reduce((sum, n) => sum + n*n, 0) / input.length);
        const [hz, clarity] = detector.findPitch(input, context.sampleRate);
        if (rms > .008 && clarity > .9 && hz > 45 && hz < 2100) {
          silence = 0;
          const raw = 69 + 12 * Math.log2(hz / 440), midi = Math.round(raw), cents = Math.round((raw - midi) * 100);
          setPitch({midi, cents, clarity});
          if (candidate === midi) stable++; else { candidate = midi; stable = 1; }
          if (stable >= 3 && current.current !== midi) {
            if (current.current !== null) callbacks.current.onOff(current.current);
            current.current = midi;
            callbacks.current.onNote({midi, cents, velocity: Math.min(rms * 5, 1), source: 'mic'});
          }
        } else if (++silence > 6) {
          if (current.current !== null) callbacks.current.onOff(current.current);
          current.current = null; candidate = -1; stable = 0; setPitch(null);
        }
        resource.frame = requestAnimationFrame(tick);
      };
      setActive(true); tick();
    } catch (e) { setError(e instanceof Error && e.message.includes('安全') ? e.message : '无法打开麦克风，请检查设备和浏览器权限。'); }
    finally { starting.current = false; }
  }, []);
  useEffect(() => stop, [stop]);
  return {active, error, pitch, start, stop};
}
