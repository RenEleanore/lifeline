import { readFileSync, writeFileSync } from 'node:fs';
import { atlasTasks, atlasTemplate } from '../src/atlas.mjs';
import { buildDigestFromPack } from './sync-pack.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const json = path => JSON.parse(read(path));
const inlineJson = value => JSON.stringify(value).replace(/</g, '\\u003c');

const manifest = json('knowledge-pack/manifest.json');
const cards = buildDigestFromPack();
const atlas = json('knowledge-pack/atlas.json');
const tasks = atlasTasks(atlas, cards, manifest.version).map(t => ({ ...t, template: atlasTemplate(t, 'YYYY-MM-DD') }));
const taskFile = 'atlas-skill/tasks.json';
const taskData = JSON.stringify(tasks, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (read(taskFile) !== taskData) throw Error('请运行 npm run build 同步公共任务');
} else writeFileSync(new URL(taskFile, root), taskData);
if (manifest.platforms.length !== Object.keys(cards).length || manifest.platforms.some(({ id }) => !cards[id])) {
  throw new Error('知识包清单与平台文件不一致');
}

// Inline the shared ES modules into a single classic script for file:// and offline use.
const shared = ['src/defaults.mjs', 'src/profile.mjs', 'engine/core.mjs', 'src/patch.mjs', 'src/atlas.mjs']
  .map(path => read(path).replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '')).join('\n');
const scripts = `<script>window.DIGEST=${inlineJson(cards)};</script>
<script>\n${read('src/reference.js')}\n</script>\n<script>
window.LIFELINE_ATLAS = ${inlineJson(atlas)};
window.LIFELINE_KB_MANIFEST = ${inlineJson(manifest)};
window.LIFELINE_EXAMPLE_PROFILE = ${inlineJson(json('schema/lifeline-profile.example.json'))};
(() => {
${shared}
${read('src/app.js').replace('/* EXAMPLES */', () => read('src/examples.js'))}
${read('src/liquid-glass.js')}
${read('src/atlas-ui.js')}
${read('src/profile-ui.js')}
})();
</script>`;
const html = read('src/template.html')
  .replace('<!-- STYLE -->', () => `<style>\n${read('src/styles.css')}</style>`)
  .replace('<!-- SCRIPTS -->', () => scripts);
if (process.argv.includes('--check')) {
  if (read('demo/index.html') !== html) throw new Error('demo/index.html 与源码不一致，请运行 npm run build');
} else writeFileSync(new URL('demo/index.html', root), html);
