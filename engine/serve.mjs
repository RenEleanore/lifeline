import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isLifelineProfile } from '../src/profile.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEMO_DIR = path.join(REPO_ROOT, 'demo');
const EXAMPLE_PROFILE = path.join(REPO_ROOT, 'schema', 'lifeline-profile.example.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const rawProfileArg = process.argv[2];
const profilePath = path.resolve(process.cwd(), rawProfileArg || 'my-accounts.lifeline.json');
const requestedPort = Number(process.argv[3] || process.env.PORT || 18790);

if (!existsSync(profilePath)) {
  mkdirSync(path.dirname(profilePath), { recursive: true });
  const example = JSON.parse(readFileSync(EXAMPLE_PROFILE, 'utf8'));
  writeFileSync(profilePath, JSON.stringify({ ...example, privacy: 'full' }, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  console.log(`已自动用示例模板初始化档案：${profilePath}`);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

const profileSignature = (text) => createHash('sha256').update(text).digest('hex');

function readJsonBody(req, limitBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function resolveDemoFile(urlPath) {
  let clean = decodeURIComponent(urlPath.split('?')[0]);
  if (clean === '/' || clean === '/demo' || clean === '/demo/') clean = '/index.html';
  else if (clean.startsWith('/demo/')) clean = clean.slice('/demo'.length);
  const rel = clean.replace(/^\/+/, '');
  const target = path.resolve(DEMO_DIR, rel);
  const demoBase = DEMO_DIR.endsWith(path.sep) ? DEMO_DIR : DEMO_DIR + path.sep;
  if (target !== DEMO_DIR && !target.startsWith(demoBase)) return null;
  if (!existsSync(target) || statSync(target).isDirectory()) return null;
  return target;
}

function createServer() {
  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

    if (reqUrl.pathname === '/api/profile') {
      if (req.method === 'GET') {
        try {
          const stat = statSync(profilePath);
          const text = readFileSync(profilePath, 'utf8');
          const profile = JSON.parse(text);
          sendJson(res, 200, { file: profilePath, mtimeMs: stat.mtimeMs, signature: profileSignature(text), profile });
        } catch (err) {
          sendJson(res, 500, { error: String(err?.message || err) });
        }
        return;
      }
      if (req.method === 'POST') {
        if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) {
          sendJson(res, 403, { error: 'Expected same-origin request' });
          return;
        }
        try {
          const body = await readJsonBody(req);
          if (!isLifelineProfile(body)) {
            sendJson(res, 400, { error: 'Expected valid lifeline-profile/0.1 JSON' });
            return;
          }
          const existing = statSync(profilePath);
          const previous = readFileSync(profilePath, 'utf8');
          const match = req.headers['if-match'];
          if (match && match !== profileSignature(previous) && Number(match) !== existing.mtimeMs) {
            sendJson(res, 409, { error: 'Profile changed on disk' });
            return;
          }
          const text = JSON.stringify(body, null, 2) + '\n';
          const temporary = `${profilePath}.${randomUUID()}.tmp`;
          const histDir = path.join(path.dirname(profilePath), '.lifeline-history');
          const stamp = new Date().toISOString().replace(/[:.]/g, '-');
          const base = path.basename(profilePath, '.json');
          const snapshot = path.join(histDir, `${base}.${stamp}-${randomUUID()}.json`);
          try {
            writeFileSync(temporary, text, { encoding: 'utf8', mode: existing.mode, flag: 'wx' });
            mkdirSync(histDir, { recursive: true });
            writeFileSync(snapshot, previous, { encoding: 'utf8', mode: existing.mode, flag: 'wx' });
            renameSync(temporary, profilePath);
          } finally { rmSync(temporary, { force: true }); }
          try {
            const snapshots = readdirSync(histDir).filter(name => name.startsWith(`${base}.`) &&
              /^\d{4}-\d{2}-\d{2}T/.test(name.slice(base.length + 1)) && name.endsWith('.json')).sort();
            while (snapshots.length > 10) unlinkSync(path.join(histDir, snapshots.shift()));
          } catch (error) {
            console.warn('档案已写入，清理旧快照失败：', error.message);
          }
          const stat = statSync(profilePath);
          sendJson(res, 200, { ok: true, mtimeMs: stat.mtimeMs, signature: profileSignature(text), file: profilePath });
        } catch (err) {
          sendJson(res, 400, { error: String(err?.message || err) });
        }
        return;
      }
      sendJson(res, 405, { error: 'Method Not Allowed' });
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      let filePath;
      try { filePath = resolveDemoFile(reqUrl.pathname); } catch { /* Invalid URL escape. */ }
      if (!filePath) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const body = readFileSync(filePath);
      res.end(filePath === path.join(DEMO_DIR, 'index.html')
        ? body.toString('utf8').replace('</head>', '<script>window.__LIFELINE_LOCAL_SYNC__=true;</script></head>')
        : body);
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
  });
}

function listenWithRetry(port, attemptsLeft = 20) {
  const server = createServer();
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      listenWithRetry(port + 1, attemptsLeft - 1);
      return;
    }
    console.error('启动失败:', err);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Lifeline 本地联动页已启动：http://127.0.0.1:${server.address().port}/`);
    console.log(`双向同步档案：${profilePath}`);
  });
}

listenWithRetry(Number.isFinite(requestedPort) && requestedPort >= 0 ? requestedPort : 18790);
