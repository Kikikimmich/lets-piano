// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { exerciseXml } from './exercise';
import { matchGroup, parseScore, readMusicXml } from './score';

describe('MusicXML timeline', () => {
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
