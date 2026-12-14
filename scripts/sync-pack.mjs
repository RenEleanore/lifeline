import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PLATFORMS_DIR = path.join(ROOT, 'knowledge-pack', 'platforms');
const DEMO_HTML = path.join(ROOT, 'demo', 'index.html');

export function buildDigestFromPack() {
  const files = readdirSync(PLATFORMS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const digest = {};
  for (const file of files) {
    const card = JSON.parse(readFileSync(path.join(PLATFORMS_DIR, file), 'utf8'));
    if (card?.id) digest[card.id] = card;
  }
  return digest;
}

const isCheck = process.argv.includes('--check');
const digest = buildDigestFromPack();
const html = readFileSync(DEMO_HTML, 'utf8');
const marker = '<script>window.DIGEST=';
const startIdx = html.indexOf(marker);
if (startIdx < 0) {
  console.error('未在 demo/index.html 中找到 <script>window.DIGEST=');
  process.exit(1);
}
const endIdx = html.indexOf('</script>', startIdx);
if (endIdx < 0) {
  console.error('demo/index.html 中 window.DIGEST 缺少 </script>');
  process.exit(1);
}
let rawEmbedded = html.slice(startIdx + marker.length, endIdx).trim();
while (rawEmbedded.endsWith(';')) rawEmbedded = rawEmbedded.slice(0, -1);

const embedded = JSON.parse(rawEmbedded);
// Preserve UI summary fields (oneLine, topRisks, todo) if already present in demo/index.html
const mergedDigest = {};
for (const [id, card] of Object.entries(digest)) {
  const prev = embedded[id] || {};
  mergedDigest[id] = {
    ...card,
    ...(prev.oneLine !== undefined ? { oneLine: prev.oneLine } : {}),
    ...(prev.topRisks !== undefined ? { topRisks: prev.topRisks } : {}),
    ...(prev.todo !== undefined ? { todo: prev.todo } : {}),
  };
}
const expectedJson = JSON.stringify(mergedDigest);
const embeddedJson = JSON.stringify(embedded);

if (isCheck) {
  if (expectedJson !== embeddedJson) {
    console.error('window.DIGEST 与 knowledge-pack/platforms/*.json 不同步，请运行 `npm run sync-pack`');
    process.exit(1);
  }
  console.log(`✓ 同源校验通过：${Object.keys(digest).length} 个平台完全一致`);
} else {
  const nextHtml = html.slice(0, startIdx) + `<script>window.DIGEST=${expectedJson};` + html.slice(endIdx);
  writeFileSync(DEMO_HTML, nextHtml, 'utf8');
  console.log(`✓ 已同步 ${Object.keys(digest).length} 个平台到 demo/index.html`);
}
