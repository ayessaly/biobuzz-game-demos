// Packs dist/ into one HTML file that opens with a double click, without a server.
// The page's Download button points to this file.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const read = (f) => readFileSync(`dist/${f}`);
let html = read('index.html').toString();
const js = html.match(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/), css = html.match(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/);
const models = Object.fromEntries(readdirSync('dist/models').map((f) => [f, `data:${f.endsWith('.json') ? 'application/json' : 'model/gltf-binary'};base64,${read(`models/${f}`).toString('base64')}`]));
html = html.replace(js[0], '').replace(css[0], () => `<style>${read(css[1])}</style>`)
  .replace('</body>', () => `<script>globalThis.__models=${JSON.stringify(models)}</script>\n<script type="module">${read(js[1]).toString().replaceAll('</script', '<\\/script')}</script>\n</body>`);
writeFileSync('dist/BIOBUZZ-all-demos.html', html);
console.log(`dist/BIOBUZZ-all-demos.html ${(html.length / 1e6).toFixed(1)} MB`);
