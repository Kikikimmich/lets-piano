// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { exerciseXml } from './exercise';
import { matchGroup, parseScore, readMusicXml } from './score';

describe('MusicXML timeline', () => {
  it('aligns separate right/left parts even if one part starts with a shorter measure',()=>{
    const part=(id:string,first:number,second:string)=>`<part id="${id}"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>${first}</duration></note></measure><measure number="2"><note><pitch><step>${second}</step><octave>4</octave></pitch><duration>4</duration></note></measure></part>`;
    const s=parseScore(`<score-partwise>${part('R',4,'D')}${part('L',2,'E')}</score-partwise>`);
    expect(s.notes.filter(n=>n.measure===2).map(n=>n.beat)).toEqual([4,4]);
    expect(s.groups[0].notes.map(n=>n.hand)).toEqual([1,2]);
  });
  it('uses MusicXML durations for dotted notes, tuplets and chords instead of guessing note types',()=>{
    const pitch='<pitch><step>C</step><octave>4</octave></pitch>';
    const s=parseScore(`<score-partwise><part id="P1"><measure><attributes><divisions>6</divisions></attributes><note>${pitch}<duration>9</duration><type>quarter</type><dot/></note><note>${pitch}<duration>2</duration><type>eighth</type><time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification></note><note><chord/>${pitch}<duration>2</duration><type>eighth</type></note><note>${pitch}<duration>2</duration></note></measure></part></score-partwise>`);
    expect(s.notes.map(n=>n.beat)).toEqual([0,1.5,1.5,1.5+1/3]);
    expect(s.notes.map(n=>n.duration)).toEqual([1.5,1/3,1/3,1/3]);
  });
  it('converts dotted metronome markings to quarter-note BPM',()=>{
    const xml=exerciseXml.replace('<sound tempo="80"/>','<direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>60</per-minute></metronome></direction-type>');
    expect(parseScore(xml).tempo).toBe(90);
  });
  it('aligns two staves and preserves simultaneous note groups', () => {
    const score = parseScore(exerciseXml);
    expect(score.measures).toBe(8);
    expect(score.beats).toBe(32);
    expect(score.notes).toHaveLength(48);
    expect(score.groups).toHaveLength(32);
    expect(score.groups[0].notes.map(n => n.midi)).toEqual([48, 60]);
    expect(score.groups[2].notes.map(n => n.midi)).toEqual([55, 64]);
    expect(score.tempo).toBe(80);
  });
  it('extends tied notes without retriggering them', () => {
    const xml = `<score-partwise><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/></note><note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/></note><note><rest/><duration>2</duration></note><note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration></note></measure></part></score-partwise>`;
    const score = parseScore(xml);
    expect(score.notes).toHaveLength(2);
    expect(score.notes[0]).toMatchObject({beat:0,duration:2,midi:60});
    expect(score.notes[1]).toMatchObject({beat:3,duration:1,midi:64});
  });
  it('requires the full chord, or the selected hand, before advancing', () => {
    const group = parseScore(exerciseXml).groups[0];
    expect(matchGroup(group, new Set([60]))).toBe(false);
    expect(matchGroup(group, new Set([60,48]))).toBe(true);
    expect(matchGroup(group, new Set([60]), 'right')).toBe(true);
    expect(matchGroup(group, new Set([48]), 'left')).toBe(true);
    expect(matchGroup(group, new Set([61]), 'right')).toBe(false);
  });
  it('reads compressed MXL using the declared container root', () => {
    const bytes = zipSync({'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="scores/main.musicxml"/></rootfiles></container>'), 'scores/main.musicxml':strToU8(exerciseXml)});
    const xml = readMusicXml(bytes.buffer as ArrayBuffer, 'study.mxl');
    expect(parseScore(xml).notes).toHaveLength(48);
  });
  it('rejects malformed and empty scores', () => {
    expect(() => parseScore('<invalid>')).toThrow();
    expect(() => parseScore('<score-partwise/>')).toThrow('没有可播放的音符');
  });
});
