import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { pianoPreset } from './piano-preset';

describe('bundled Steinway instrument',()=>{
  it('covers all 88 piano keys at every velocity with exactly one mapped sample',()=>{
    for(let note=21;note<=108;note++) for(let velocity=1;velocity<=127;velocity++) {
      const matches=pianoPreset.groups.flatMap(g=>g.velRange && velocity>=g.velRange[0] && velocity<=g.velRange[1] ? g.regions.filter(r=>r.keyRange && note>=r.keyRange[0] && note<=r.keyRange[1]) : []);
      expect(matches,`key ${note} velocity ${velocity}`).toHaveLength(1);
    }
  });
  it('ships every mapped sample as real Ogg audio under URL-safe filenames',async()=>{
    const paths=Object.values(pianoPreset.samples.map!);
    expect(paths).toHaveLength(78);
    const results=await Promise.all(paths.map(async path=>{
      expect(path).toMatch(/^[A-Za-z0-9_-]+$/);
      const buffer=await readFile(new URL(`../../public/audio/splendid-grand/${path}.ogg`,import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));
      return buffer.subarray(0,4).toString();
    }));
    expect(results.every(header=>header==='OggS')).toBe(true);
  });
});
