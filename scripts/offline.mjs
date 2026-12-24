// Writes dist/sw.js: the list of files the browser keeps for use without internet.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const files = readdirSync('dist', { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(`dist/${f}`).isFile() && f !== 'sw.js' && !f.startsWith('.')).sort();
const source = readFileSync('scripts/sw.js', 'utf8'), hash = createHash('sha256').update(source);
for (const f of files) hash.update(f).update(readFileSync(`dist/${f}`));
const list = files.map((f) => (f === 'index.html' ? '' : f)); // the page itself is saved under the site's address
writeFileSync('dist/sw.js', source.replace('__FILES__', JSON.stringify(list)).replace('__VERSION__', `'${hash.digest('hex').slice(0, 12)}'`));
console.log(`dist/sw.js keeps ${files.length} files`);
