import fs from 'node:fs';
import path from 'node:path';
import { transform } from 'esbuild';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

const STATIC_FILES = [
  'index.html',
  'manifest.json',
  'robots.txt',
  'sitemap.xml',
  'llms.txt',
  'ai-catalog.json',
  'ard.json'
];

const STATIC_DIRS = [
  'assets',
  'vendor',
  '.well-known'
];

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      if (srcDir.endsWith(path.sep + 'vendor') && entry.name.endsWith('.js')) {
        const lf = fs.readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n');
        fs.writeFileSync(destPath, lf, 'utf8');
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }
}

async function minifyDir(subDir, loader) {
  const srcDir = path.join(ROOT, subDir);
  const destDir = path.join(DIST, subDir);
  if (!fs.existsSync(srcDir)) return [];
  fs.mkdirSync(destDir, { recursive: true });

  const results = [];
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if ((loader === 'js' && ext !== '.js') || (loader === 'css' && ext !== '.css')) continue;

    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    const code = fs.readFileSync(srcPath, 'utf8');
    const out = await transform(code, {
      loader,
      minify: true,
      charset: 'utf8',
      target: loader === 'js' ? ['es2020'] : undefined,
      legalComments: 'none'
    });
    fs.writeFileSync(destPath, out.code, 'utf8');
    results.push({
      file: `${subDir}/${entry.name}`,
      rawBytes: Buffer.byteLength(code, 'utf8'),
      minBytes: Buffer.byteLength(out.code, 'utf8')
    });
  }
  return results;
}

async function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  for (const file of STATIC_FILES) {
    const src = path.join(ROOT, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(DIST, file));
    }
  }
  for (const dir of STATIC_DIRS) {
    copyDirRecursive(path.join(ROOT, dir), path.join(DIST, dir));
  }

  const jsStats = await minifyDir('js', 'js');
  const cssStats = await minifyDir('css', 'css');
  const allStats = [...cssStats, ...jsStats];

  let totalRaw = 0;
  let totalMin = 0;
  for (const s of allStats) {
    totalRaw += s.rawBytes;
    totalMin += s.minBytes;
    const savedPct = s.rawBytes > 0 ? Math.round(((s.rawBytes - s.minBytes) / s.rawBytes) * 100) : 0;
    console.log(`${s.file}: ${(s.rawBytes / 1024).toFixed(1)} KB -> ${(s.minBytes / 1024).toFixed(1)} KB (-${savedPct}%)`);
  }
  const totalPct = totalRaw > 0 ? Math.round(((totalRaw - totalMin) / totalRaw) * 100) : 0;
  console.log(`TOTAL CSS+JS: ${(totalRaw / 1024).toFixed(1)} KB -> ${(totalMin / 1024).toFixed(1)} KB (-${totalPct}%)`);
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
