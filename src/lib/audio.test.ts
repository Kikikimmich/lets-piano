import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pianoPreset } from './piano-preset';
import { PianoAudio } from './audio';
import type { ScoreNote } from './score';

const instrument=vi.hoisted(()=>({start:vi.fn(),stop:vi.fn(),dispose:vi.fn(),load:vi.fn(),handles:[] as ReturnType<typeof vi.fn>[]}));
vi.mock('smplr',async importOriginal=>{
  const original=await importOriginal<typeof import('smplr')>();
  return {...original,Sampler:vi.fn(()=>({ready:Promise.resolve(),loader:{load:instrument.load},start:instrument.start,stop:instrument.stop,dispose:instrument.dispose}))};
});
const param=()=>({value:0,setTargetAtTime:vi.fn()});
class Context {
  state='running';currentTime=10;destination={};
  createGain(){return {gain:param(),connect:vi.fn()};}
  createDynamicsCompressor(){return {threshold:param(),knee:param(),ratio:param(),connect:vi.fn()};}
}
const note:ScoreNote={midi:60,beat:0,duration:1,hand:1,measure:1,velocity:.7};
beforeEach(()=>{
  vi.stubGlobal('AudioContext',Context);
  instrument.start.mockReset();instrument.stop.mockReset();instrument.dispose.mockReset();instrument.handles=[];
  instrument.start.mockImplementation(()=>{const stop=vi.fn();instrument.handles.push(stop);return stop;});
  instrument.load.mockReset().mockResolvedValue(new Map(pianoPreset.groups.flatMap(g=>g.regions.map(r=>[r.sample,{}]))));
});
describe('piano voice isolation',()=>{
  it('releasing a live key never cuts the same pitch in the score',async()=>{
    const piano=new PianoAudio();await piano.ready();piano.schedule(note,10.1,2);piano.noteOn(60);piano.noteOff(60);
    const calls=instrument.start.mock.calls.map(([event])=>event);
    expect(calls[0].stopId).not.toBe(calls[1].stopId);
    expect(calls[0]).toMatchObject({time:10.1,duration:2});
    expect(instrument.stop).toHaveBeenLastCalledWith({stopId:'live:60'});
    expect(instrument.handles[0]).not.toHaveBeenCalled();
  });
  it('keeps overlapping same-pitch score voices independent',async()=>{
    const piano=new PianoAudio();await piano.ready();piano.schedule(note,10.1,2);piano.schedule(note,10.6,1);
    expect(instrument.start.mock.calls[0][0].stopId).not.toBe(instrument.start.mock.calls[1][0].stopId);
    expect(instrument.stop).not.toHaveBeenCalled();
  });
  it('cancels future playback voices on seek without killing live input',async()=>{
    const piano=new PianoAudio();await piano.ready();piano.schedule(note,12,1);piano.noteOn(64);instrument.stop.mockClear();piano.stopPlayback();
    expect(instrument.handles[0]).toHaveBeenCalled();expect(instrument.handles[1]).not.toHaveBeenCalled();expect(instrument.stop).not.toHaveBeenCalled();
  });
  it('rejects an incompletely decoded sound bank and allows retry',async()=>{
    const piano=new PianoAudio();instrument.load.mockResolvedValueOnce(new Map());
    await expect(piano.ready()).rejects.toThrow('decoding incomplete');expect(instrument.dispose).toHaveBeenCalledOnce();
    await expect(piano.ready()).resolves.toBeUndefined();
  });
});
