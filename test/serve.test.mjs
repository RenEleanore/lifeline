import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('engine/serve.mjs 初始化档案、注入本地同步标记并支持读写同步', async () => {
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'lifeline-serve-'));
  const profileFile = path.join(tmpDir, 'test.lifeline.json');
  const port = 19790 + Math.floor(Math.random() * 500);

  const proc = spawn(process.execPath, [path.join(ROOT, 'engine', 'serve.mjs'), profileFile, String(port)], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('serve.mjs 启动超时')), 5000);
      proc.stdout.on('data', (chunk) => {
        if (chunk.toString('utf8').includes('Lifeline 本地联动页已启动')) {
          clearTimeout(timer);
          resolve();
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`serve.mjs 提前退出: ${code}`));
      });
    });

    const htmlRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('window.__LIFELINE_LOCAL_SYNC__=true;'), '应注入本地同步标记');

    const getRes = await fetch(`http://127.0.0.1:${port}/api/profile`);
    assert.equal(getRes.status, 200);
    const data = await getRes.json();
    assert.equal(data.profile.format, 'lifeline-profile/0.1');
    assert.equal(data.profile.privacy, 'full');

    const updated = structuredClone(data.profile);
    updated.owner = { ...(updated.owner || {}), note: 'serve-test-ok' };
    const postRes = await fetch(`http://127.0.0.1:${port}/api/profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updated),
    });
    assert.equal(postRes.status, 200);

    const saved = JSON.parse(readFileSync(profileFile, 'utf8'));
    assert.equal(saved.owner.note, 'serve-test-ok');

    const fixedTime = 1_700_000_000;
    utimesSync(profileFile, fixedTime, fixedTime);
    const before = await (await fetch(`http://127.0.0.1:${port}/api/profile`)).json();
    assert.equal(before.signature, (await postRes.json()).signature);
    assert.notEqual(before.signature, data.signature);
    saved.owner.note = 'disk-edit-new';
    writeFileSync(profileFile, JSON.stringify(saved));
    utimesSync(profileFile, fixedTime, fixedTime);
    const after = await (await fetch(`http://127.0.0.1:${port}/api/profile`)).json();
    assert.equal(after.mtimeMs, before.mtimeMs);
    assert.notEqual(after.signature, before.signature);
    assert.equal(after.profile.owner.note, 'disk-edit-new');
  } finally {
    proc.kill();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
