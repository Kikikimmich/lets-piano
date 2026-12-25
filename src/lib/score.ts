import { strFromU8, unzipSync } from 'fflate';

export type ScoreNote = { midi: number; beat: number; duration: number; measure: number; hand: number; velocity: number };
export type NoteGroup = { beat: number; notes: ScoreNote[]; measure: number };
export type ScoreBar = {beat: number; length: number; beats: number; beatType: number};
export type Score = { title: string; composer: string; notes: ScoreNote[]; groups: NoteGroup[]; bars: ScoreBar[]; measures: number; beats: number; tempo: number; time: string; xml: string };
const steps: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const value = (el: Element, name: string, fallback = '') => el.querySelector(name)?.textContent?.trim() || fallback;
const num = (el: Element, name: string, fallback = 0) => Number(value(el, name, String(fallback)));

export function parseScore(xml: string): Score {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror') || !doc.querySelector('score-partwise')) throw new Error('请使用有效的 MusicXML（score-partwise）乐谱。');
  const notes: ScoreNote[] = [];
  const bars: ScoreBar[] = [];
  const relativeNotes: ScoreNote[] = [];
  let totalBeats = 0, measures = 0, tempo = 80, time = '4/4';
  const sound = doc.querySelector('sound[tempo]');
  if (sound) tempo = Number(sound.getAttribute('tempo')) || 80;
  else if (doc.querySelector('metronome')) {
    const mark=doc.querySelector('metronome')!;
    const units: Record<string,number>={whole:4,half:2,quarter:1,eighth:.5,'16th':.25};
    const dots=mark.querySelectorAll('beat-unit-dot').length;
    tempo=num(mark,'per-minute',80)*(units[value(mark,'beat-unit','quarter')] ?? 1)*(2-2**(-dots));
  }
  const parts = Array.from(doc.querySelectorAll('score-partwise > part'));
  for (const [partIndex,part] of parts.entries()) {
    let divisions = 1, beat = 0, measureBeats = 4, beatsPerBar = 4, beatType = 4, chromatic = 0;
    const singleStaffPart = !part.querySelector('staves') || num(part,'staves',1)===1;
    const ties = new Map<string, ScoreNote>();
    const partMeasures = Array.from(part.children).filter(x => x.tagName === 'measure');
    measures = Math.max(measures, partMeasures.length);
    for (let mi = 0; mi < partMeasures.length; mi++) {
      const measure = partMeasures[mi];
      const attr = measure.querySelector('attributes');
      if (attr) {
        divisions = num(attr, 'divisions', divisions);
        if (attr.querySelector('time')) {
          const beats = value(attr, 'time > beats','4').split('+').reduce((a,b)=>a+Number(b),0), unit = num(attr, 'time > beat-type', 4);
          beatsPerBar = beats; beatType = unit;
          time = `${beats}/${unit}`;
          measureBeats = beats * 4 / unit;
        }
        chromatic = num(attr, 'transpose > chromatic', chromatic);
      }
      const start = beat;
      let cursor = start, previousOnset = start, furthest = start;
      for (const item of Array.from(measure.children)) {
        const duration = num(item, 'duration') / divisions;
        if (item.tagName === 'backup') cursor -= duration;
        if (item.tagName === 'forward') { cursor += duration; furthest = Math.max(furthest, cursor); }
        if (item.tagName !== 'note' || item.querySelector('grace')) continue;
        const isChord = !!item.querySelector('chord');
        const onset = isChord ? previousOnset : cursor;
        if (item.querySelector('pitch')) {
          const midi = (num(item, 'pitch > octave', 4) + 1) * 12 + (steps[value(item, 'pitch > step', 'C')] ?? 0) + num(item, 'pitch > alter') + chromatic;
        const tieKey = `${midi}:${value(item, 'voice', '1')}:${value(item, 'staff', '1')}`;
          const stop = item.querySelector('tie[type="stop"], tied[type="stop"]');
          const note: ScoreNote = { midi, beat: onset-start, duration, measure: mi + 1, hand: parts.length===2 && singleStaffPart ? partIndex+1 : num(item, 'staff', 1), velocity: .7 };
          if (stop && ties.has(tieKey)) ties.get(tieKey)!.duration += duration;
          else relativeNotes.push(note);
          if (item.querySelector('tie[type="start"], tied[type="start"]')) ties.set(tieKey, stop && ties.has(tieKey) ? ties.get(tieKey)! : note);
          else ties.delete(tieKey);
        }
        if (!isChord) { previousOnset = onset; cursor += duration; }
        furthest = Math.max(furthest, cursor, onset + duration);
      }
      // Preserve pickup measures; pad ordinary incomplete measures to the time signature.
      beat = measure.getAttribute('implicit') === 'yes' || mi === 0 ? furthest : Math.max(start + measureBeats, furthest);
      const length=beat-start;
      if (!bars[mi]) bars[mi]={beat:0,length,beats:beatsPerBar,beatType};
      else bars[mi].length=Math.max(bars[mi].length,length);
    }
    totalBeats = Math.max(totalBeats, beat);
  }
  totalBeats=0;
  for (const bar of bars) { bar.beat=totalBeats; totalBeats+=bar.length; }
  for (const note of relativeNotes) { note.beat+=bars[note.measure-1].beat; notes.push(note); }
  notes.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
  if (!notes.length) throw new Error('乐谱中没有可播放的音符，请检查识谱结果。');
  const groups: NoteGroup[] = [];
  for (const note of notes) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.beat - note.beat) < .001) last.notes.push(note);
    else groups.push({ beat: note.beat, notes: [note], measure: note.measure });
  }
  return { title: doc.querySelector('work-title, movement-title')?.textContent || '未命名乐谱', composer: doc.querySelector('creator[type="composer"]')?.textContent || '我的乐谱', notes, groups, bars, measures, beats: totalBeats, tempo, time, xml };
}

export function readMusicXml(data: ArrayBuffer, name: string): string {
  if (!name.toLowerCase().endsWith('.mxl')) return new TextDecoder().decode(data);
  let expanded = 0;
  const files = unzipSync(new Uint8Array(data), {filter: file => {
    expanded += file.originalSize;
    if (file.originalSize > 20 * 1024 * 1024 || expanded > 30 * 1024 * 1024) throw new Error('MXL 解压后的内容过大，请精简乐谱后重试。');
    return /\.(xml|musicxml)$/i.test(file.name);
  }});
  const container = files['META-INF/container.xml'];
  let path: string | undefined;
  if (container) path = new DOMParser().parseFromString(strFromU8(container), 'application/xml').querySelector('rootfile')?.getAttribute('full-path') || undefined;
  path ||= Object.keys(files).find(x => /\.(xml|musicxml)$/i.test(x) && !x.startsWith('META-INF'));
  if (!path || !files[path]) throw new Error('MXL 压缩包中未找到乐谱。');
  return strFromU8(files[path]);
}

export function noteName(midi: number, withOctave = true) {
  return ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][((midi % 12) + 12) % 12] + (withOctave ? Math.floor(midi / 12) - 1 : '');
}

export function matchGroup(group: NoteGroup, played: Set<number>, hand: 'both' | 'right' | 'left' = 'both'): boolean {
  const expected = group.notes.filter(n => hand === 'both' || n.hand === (hand === 'right' ? 1 : 2));
  return expected.length > 0 && expected.every(n => played.has(n.midi));
}
