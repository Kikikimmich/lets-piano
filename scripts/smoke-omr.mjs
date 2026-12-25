import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {parseScore, readMusicXml} from '../src/lib/score.ts';

globalThis.DOMParser = new JSDOM().window.DOMParser;
const base = process.env.TEST_BASE_URL || 'http://localhost:3001';
const file = await fs.readFile('public/samples/five-finger-study.pdf');
const data = new FormData(); data.append('score', new Blob([file], {type: 'application/pdf'}), 'study.pdf');
const upload = await fetch(`${base}/api/recognize`, {method: 'POST', body: data});
assert.equal(upload.status, 202, await upload.clone().text());
const {id} = await upload.json();
console.log('OMR job:', id);
const started = Date.now();
while (Date.now() - started < 330_000) {
  const r = await fetch(`${base}/api/jobs/${id}`), job = await r.json();
  assert.notEqual(job.status, 'error', job.error);
  if (job.status === 'done') {
    const response = await fetch(`${base}/api/jobs/${id}/score`);
    assert.equal(response.status, 200);
    const score = parseScore(readMusicXml(await response.arrayBuffer(), job.filename));
    assert.ok(score.notes.length > 0, 'Expected recognized playable notes');
    assert.equal(score.measures, 8);
    assert.equal(score.notes.length, 48);
    console.log(`PASS: PDF → Audiveris → MXL → ${score.notes.length} notes / ${score.measures} measures / ${score.beats} beats`);
    process.exit(0);
  }
  await new Promise(resolve => setTimeout(resolve, 1000));
}
throw new Error('OMR job timed out');
