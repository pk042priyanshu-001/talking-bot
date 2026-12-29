// Rebuilds worker.js and codec-worker.js (the ZONOS3-Mini voice engine) from Zyphra's source. Only needed to update them:
//   git clone https://github.com/Zyphra/ZONOS3-Mini && node vendor/zonos3/build.mjs <that folder>
import { build } from 'esbuild';
import { readFileSync, readdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), repo = resolve(process.argv[2] || '.'), src = join(repo, 'servers/web/src');
// Their code is written for Vite: teach esbuild the two Vite-only imports it uses.
const vite = { name: 'vite-isms', setup(b) {
  b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' }));
  b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
  b.onLoad({ filter: /gpu[\/\\]device\.ts$/ }, (a) => {
    const s = readFileSync(a.path, 'utf8'), glob = /import\.meta\.glob\('\.\/kernels\/\*\.wgsl',[^)]*\)/; if (!glob.test(s)) throw new Error('ZONOS3 changed: the shader import in gpu/device.ts looks different');
    const dir = join(dirname(a.path), 'kernels'), all = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.wgsl')).map((f) => [`./kernels/${f}`, readFileSync(join(dir, f), 'utf8')]));
    return { contents: s.replace(glob, () => JSON.stringify(all)), loader: 'ts' }; });
} };
await build({ entryPoints: { worker: join(src, 'worker.ts'), 'codec-worker': join(src, 'codec-worker.ts') }, bundle: true, format: 'esm', platform: 'browser', target: 'chrome122', minify: true, legalComments: 'inline', outdir: here, plugins: [vite], logLevel: 'warning' });
copyFileSync(join(repo, 'LICENSE'), join(here, 'LICENSE')); copyFileSync(join(repo, 'NOTICE'), join(here, 'NOTICE'));
writeFileSync(join(here, 'VERSION'), `Zyphra/ZONOS3-Mini ${execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()}\n`);
console.log('zonos3 engine built');
