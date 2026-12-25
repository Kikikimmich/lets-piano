// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ScoreTransport } from './transport';
import type { TransportAudio } from './transport';
import { parseScore } from './score';
import type { ScoreNote } from './score';
import { exerciseXml } from './exercise';

class Clock implements TransportAudio {
  time=10;
  notes: {note:ScoreNote; time:number; duration:number}[]=[];
  clicks: {time:number;accent:boolean}[]=[];
  cancelled=0;
  now() {return this.time;}
  schedule(note:ScoreNote,time:number,duration:number) {this.notes.push({note,time,duration});}
  click(accent:boolean,time:number) {this.clicks.push({time,accent});}
  stopPlayback() {this.cancelled++;}
}
function pumpTo(clock:Clock,player:ScoreTransport,time:number,step=.025) {
  while(clock.time<time) {clock.time=Math.min(time,clock.time+step);player.pump();}
}
describe('audio-clock transport',()=>{
  it('starts both hands at the exact same timestamp, with full notated durations',()=>{
    const c=new Clock(), p=new ScoreTransport(c,parseScore(exerciseXml),60);
    p.start();
    expect(c.notes.map(n=>n.note.midi)).toEqual([48,60]);
    expect(c.notes[0].time).toBe(c.notes[1].time);
    expect(c.notes[0].time).toBeCloseTo(10.035);
    expect(c.notes[0].duration).toBeCloseTo(2);
    expect(c.notes[1].duration).toBeCloseTo(1);
  });
  it('keeps eighths and chords evenly spaced despite irregular timer polling',()=>{
    const score=parseScore(exerciseXml);
    score.notes=score.notes.map(n=>({...n,beat:n.beat/2,duration:n.duration/2}));score.beats/=2;
    const c=new Clock(),p=new ScoreTransport(c,score,120); p.start();
    for(const t of [10.11,10.27,10.49,10.62,10.85,11.07]) {c.time=t;p.pump();}
    const right=c.notes.filter(n=>n.note.hand===1);
    expect(right.length).toBeGreaterThanOrEqual(5);
    for(let i=1;i<right.length;i++) expect(right[i].time-right[i-1].time).toBeCloseTo(.25);
  });
  it('changes tempo without jumping the score, cancels future old events and schedules each note once',()=>{
    const c=new Clock(),p=new ScoreTransport(c,parseScore(exerciseXml),60);p.start();
    pumpTo(c,p,10.535);
    expect(p.beat).toBeCloseTo(.5);
    const cancelled=c.cancelled, count=c.notes.length;
    p.setTempo(120);
    expect(p.beat).toBeCloseTo(.5);
    expect(c.cancelled).toBe(cancelled+1);
    pumpTo(c,p,11);
    const next=c.notes.slice(count).filter(n=>n.note.beat===1);
    expect(next).toHaveLength(1);
    expect(next[0].time).toBeCloseTo(10.82);
  });
  it('does not burst expired notes after a long UI stall',()=>{
    const c=new Clock(),p=new ScoreTransport(c,parseScore(exerciseXml),120);p.start();
    const count=c.notes.length;c.time=16;p.pump();
    expect(c.notes.slice(count).every(n=>n.note.beat+n.note.duration>11.9)).toBe(true);
    expect(c.notes.slice(count).every(n=>n.time>=16)).toBe(true);
  });
  it('pauses, seeks and resumes without retaining queued old notes',()=>{
    const c=new Clock(),p=new ScoreTransport(c,parseScore(exerciseXml),60);p.start();
    c.time=10.535;p.pause();expect(p.beat).toBeCloseTo(.5);
    c.time=20;expect(p.beat).toBeCloseTo(.5);
    p.seek(8);p.start();expect(p.beat).toBe(8);
    expect(c.notes.at(-1)?.note.measure).toBe(3);
  });
  it('merges simultaneous unisons but retains overlapping same-pitch notes in separate voices',()=>{
    const score=parseScore(exerciseXml), first=score.notes[0];
    score.notes=[first,{...first,hand:1},{...first,beat:.25,duration:1,hand:1}];
    const c=new Clock(),p=new ScoreTransport(c,score,60);p.start();
    expect(c.notes).toHaveLength(2);
    expect(c.notes[0].duration).toBe(2);
    expect(c.notes[1].time-c.notes[0].time).toBeCloseTo(.25);
  });
  it('schedules the next loop in advance so the boundary has no gap',()=>{
    const score=parseScore(exerciseXml);score.beats=1;score.notes=score.notes.filter(n=>n.beat===0).map(n=>({...n,duration:1}));
    const c=new Clock(),p=new ScoreTransport(c,score,120);p.loop=true;p.start();
    pumpTo(c,p,10.31);
    expect(c.notes).toHaveLength(4);
    expect(c.notes[2].time-c.notes[0].time).toBeCloseTo(.5);
  });
  it('accents the actual start of each bar, including a changed time signature',()=>{
    const score=parseScore(exerciseXml);score.bars=[{beat:0,length:3,beats:3,beatType:4},{beat:3,length:2,beats:2,beatType:4}];score.beats=5;
    const c=new Clock(),p=new ScoreTransport(c,score,120);p.metronome=true;p.start();pumpTo(c,p,12.55);
    expect(c.clicks.map(n=>n.accent)).toEqual([true,false,false,true,false]);
    expect(c.clicks[3].time-c.clicks[0].time).toBeCloseTo(1.5);
  });
});
