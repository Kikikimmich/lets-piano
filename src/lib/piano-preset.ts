import { pianoToPreset } from 'smplr';

// Every source file is an isolated piano key, not a musical performance.
export const PIANO_ROOTS = [23, 27, 33, 38, 43, 48, 53, 57, 60, 64, 67, 72, 77, 81, 85, 89, 93, 97, 100, 104, 108];
export const pianoPreset = pianoToPreset({
  baseUrl: '/audio/splendid-grand', formats: ['ogg'], detune: 0, decayTime: .24,
  notesToLoad: { notes: PIANO_ROOTS, velocityRange: [1, 127] },
});
pianoPreset.meta = {
  name: 'Splendid Grand Piano · Steinway', license: 'Public Domain (AKAI samples)',
  source: 'https://github.com/sfzinstruments/SplendidGrandPiano',
};
// Avoid spaces and '#' in served filenames: some dev servers parse decoded '#'
// as a URL fragment and return index.html instead of the sharp-note sample.
pianoPreset.samples.map = Object.fromEntries(
  [...new Set(pianoPreset.groups.flatMap(g=>g.regions.map(r=>r.sample)))].map(name=>[name,name.replaceAll(' ','_').replaceAll('#','sharp')]),
);
