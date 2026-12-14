import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const json = path => JSON.parse(read(path));
const inlineJson = value => JSON.stringify(value).replace(/</g, '\\u003c');

const manifest = json('knowledge-pack/manifest.json');
const cards = Object.fromEntries(readdirSync(new URL('knowledge-pack/platforms/', root))
  .filter(name => name.endsWith('.json')).sort().map(name => {
    const card = json(`knowledge-pack/platforms/${name}`);
    return [card.id, card];
  }));
if (manifest.platforms.length !== Object.keys(cards).length || manifest.platforms.some(({ id }) => !cards[id])) {
  throw new Error('知识包清单与平台文件不一致');
}

// Inline the shared ES modules into a single classic script for file:// and offline use.
const shared = ['src/defaults.mjs', 'src/profile.mjs', 'engine/core.mjs', 'src/patch.mjs']
  .map(path => read(path).replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '')).join('\n');
const scripts = `<script>\n${read('src/reference.js')}\n</script>\n<script>
window.LIFELINE_KB_MANIFEST = ${inlineJson(manifest)};
window.DIGEST = ${inlineJson(cards)};
window.LIFELINE_EXAMPLE_PROFILE = ${inlineJson(json('schema/lifeline-profile.example.json'))};
(() => {
${shared}
${read('src/app.js').replace('/* EXAMPLES */', () => read('src/examples.js'))}
${read('src/profile-ui.js')}
})();
</script>`;
const html = read('src/template.html')
  .replace('<!-- STYLE -->', () => `<style>\n${read('src/styles.css')}</style>`)
  .replace('<!-- SCRIPTS -->', () => scripts);
if (process.argv.includes('--check')) {
  if (read('demo/index.html') !== html) throw new Error('demo/index.html 与源码不一致，请运行 npm run build');
} else writeFileSync(new URL('demo/index.html', root), html);
