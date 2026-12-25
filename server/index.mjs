import express from 'express';
import multer from 'multer';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// A tiny .env loader; variables set by the caller always take precedence.
if (existsSync(path.join(root, '.env'))) {
  for (const line of readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)\s*=\s*(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}
const app = express();
const jobs = new Map();
const dataDir = path.join(root, '.data');
await mkdir(dataDir, { recursive: true });
const upload = multer({ dest: dataDir, limits: { fileSize: 20 * 1024 * 1024, files: 1 } });

async function findExecutable(dir, name) {
  if (!existsSync(dir)) return null;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name.toLowerCase() === name.toLowerCase()) return full;
    if (entry.isDirectory() && !['runtime', 'lib', 'legal'].includes(entry.name)) {
      const found = await findExecutable(full, name); if (found) return found;
    }
  }
  return null;
}
async function omrExecutable() {
  if (process.env.AUDIVERIS_BIN) return process.env.AUDIVERIS_BIN;
  const local = await findExecutable(path.join(root, '.omr'), process.platform === 'win32' ? 'Audiveris.exe' : 'Audiveris');
  if (local) return local;
  if (process.platform === 'win32') {
    for (const base of [process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)) {
      const candidate = path.join(base, 'Audiveris', 'Audiveris.exe'); if (existsSync(candidate)) return candidate;
    }
    return null;
  }
  for (const p of ['/usr/bin/Audiveris', '/opt/audiveris/bin/Audiveris', '/usr/local/bin/Audiveris']) if (existsSync(p)) return p;
  return null;
}

app.get('/api/health', async (_req, res) => res.json({ ok: true, omr: !!(await omrExecutable()), engine: 'Audiveris', maxFileMb: 20 }));
app.post('/api/recognize', upload.single('score'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: '请选择一个 PDF 文件。' });
    const buffer = await readFile(req.file.path);
    if (!buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
      await rm(req.file.path, { force: true });
      return res.status(400).json({ error: '文件内容不是有效的 PDF。' });
    }
    const binary = await omrExecutable();
    if (!binary) {
      await rm(req.file.path, { force: true });
      return res.status(503).json({ error: 'PDF 识谱引擎尚未安装。请在项目目录运行 npm run setup:omr，或在 .env 中配置 AUDIVERIS_BIN。也可以直接导入 MusicXML / MXL。' });
    }
    if ([...jobs.values()].filter(j => ['queued', 'processing'].includes(j.status)).length >= 4) {
      await rm(req.file.path, { force: true });
      return res.status(429).json({ error: '识谱任务较多，请稍后重试。' });
    }
    const id = randomUUID(), output = path.join(dataDir, id);
    await mkdir(output);
    const input = path.join(output, 'source.pdf');
    await rename(req.file.path, input);
    const job = { id, status: 'queued', created: Date.now(), output, input, binary, progress: '等待识谱引擎…' };
    jobs.set(id, job);
    res.status(202).json({ id, status: job.status });
    drainQueue();
  } catch (e) { if (req.file) await rm(req.file.path, { force: true }); next(e); }
});

let running = false;
async function drainQueue() {
  if (running) return;
  const job = [...jobs.values()].find(j => j.status === 'queued');
  if (!job) return;
  running = true; job.status = 'processing'; job.progress = '正在分析页面、五线谱与音符…';
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(job.binary, ['-batch', '-export', '-output', job.output, '--', job.input], { windowsHide: true, shell: false, cwd: root });
      let log = '';
      const collect = data => {
        log = (log + data.toString()).slice(-6000);
        if (/PAGE|RHYTHMS|LINKS|REDUCTION|SCORE/i.test(log)) job.progress = '正在解析节奏与声部，生成 MusicXML…';
      };
      child.stdout?.on('data', collect); child.stderr?.on('data', collect);
      const timeout = setTimeout(() => { child.kill(); reject(new Error('识谱超时（5 分钟）。请拆分 PDF 后重新上传。')); }, 300_000);
      child.on('error', err => { clearTimeout(timeout); reject(new Error(`无法启动 Audiveris：${err.code || '请检查安装'}`)); });
      child.on('close', code => {
        clearTimeout(timeout);
        if (code === 0) resolve(); else { console.error('[OMR]', log); reject(new Error('识谱失败。请使用清晰的印刷钢琴谱，或在 Audiveris 中校正后导出 MusicXML。')); }
      });
    });
    const files = await findScores(job.output);
    if (!files.length) throw new Error('未识别到可导出的乐谱。请尝试更清晰的 PDF，或导入 MusicXML。');
    job.result = files[0]; job.filename = path.basename(files[0]);
    job.warning = files.length > 1 ? `识别到 ${files.length} 个乐章，本次载入第一个。其他乐章保存在本地 .data 目录中。` : null;
    job.status = 'done'; job.progress = '识谱完成';
  } catch (e) { job.status = 'error'; job.error = e.message; }
  finally { await rm(job.input, { force: true }); running = false; drainQueue(); }
}
async function findScores(dir) {
  const out = [];
  for (const f of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, f.name);
    if (f.isDirectory()) out.push(...await findScores(full));
    else if (/\.(mxl|musicxml|xml)$/i.test(f.name)) out.push(full);
  }
  return out.sort();
}
app.get('/api/jobs/:id', (req, res) => {
  const j = jobs.get(req.params.id);
  if (!j) return res.status(404).json({ error: '识谱任务不存在或已过期。' });
  res.json({ id: j.id, status: j.status, progress: j.progress, error: j.error, warning: j.warning, filename: j.filename });
});
app.get('/api/jobs/:id/score', (req, res) => {
  const j = jobs.get(req.params.id);
  if (!j || j.status !== 'done') return res.status(404).json({ error: '识谱结果尚未生成。' });
  res.download(j.result, j.filename, {dotfiles: 'allow'});
});
setInterval(async () => {
  for (const [id, j] of jobs) if (Date.now() - j.created > 24 * 3600_000 && !['queued','processing'].includes(j.status)) {
    await rm(j.output, { recursive: true, force: true }); jobs.delete(id);
  }
}, 3600_000).unref();

app.use('/api', (_req, res) => res.status(404).json({ error: '接口不存在。' }));
if (existsSync(path.join(root, 'dist'))) {
  app.use(express.static(path.join(root, 'dist')));
  app.get('/{*path}', (_req, res) => res.sendFile(path.join(root, 'dist/index.html')));
}
app.use((err, _req, res, _next) => {
  console.error(err.message);
  res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 500).json({ error: err.code === 'LIMIT_FILE_SIZE' ? '文件不能超过 20 MB。' : '请求处理失败，请稍后重试。' });
});
const port = Number(process.env.PORT || 3001);
app.listen(port, '0.0.0.0', () => console.log(`P&NO API → http://localhost:${port}`));
