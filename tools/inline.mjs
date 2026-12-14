// Inlines dist/game.js into a copy of index.html -> dist/index.html (one self-contained file).
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync('index.html', 'utf8');
const js = readFileSync('dist/game.js', 'utf8').replace(/<\/script/gi, '<\\/script');
const tag = '<script type="module" src="js/main.js"></script>';
if (!html.includes(tag)) throw new Error('module script tag not found in index.html');
writeFileSync('dist/index.html', html.replace(tag, () => `<script>\n${js}\n</script>`));
console.log('dist/index.html', Math.round(readFileSync('dist/index.html').length / 1024) + ' KB');
