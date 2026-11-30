// scripts/verify-scroll-fx.mjs
// Verifikasi animasi scroll beranda (css/home-scroll-fx.css) di ukuran ponsel.
// Pakai playwright-core yang sudah ada di devDependencies repo, dengan Chrome/Edge yang terpasang.
//   node scripts/verify-scroll-fx.mjs            (memakai dist/ jika ada, selain itu akar repo)
//   CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe" node scripts/verify-scroll-fx.mjs
// Keluar dengan kode 1 bila ada pemeriksaan yang gagal.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const SERVE = fs.existsSync(path.join(ROOT, 'dist', 'index.html')) ? path.join(ROOT, 'dist') : ROOT;
const CSS_FILE = path.join(ROOT, 'css', 'home-scroll-fx.css');

const HEADINGS = ['.slide-main-title', '.hc-title', '.moments-main-title', '.mvp-slide-header .section-title', '.sponsors-official-title', '#saranTitle'];
const CAROUSEL_CARDS = '#momentsCarousel > .moment-card';
const COMPOSITOR_OK = new Set(['opacity', 'translate', 'scale', 'rotate', 'transform', 'offset', 'easing', 'composite', 'computedOffset']);

function findBrowser() {
  const c = [process.env.CHROME_PATH, process.env.EDGE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);
  for (const p of c) if (fs.existsSync(p)) return p;
  throw new Error('Chrome/Edge tidak ditemukan. Set CHROME_PATH.');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
function serve() {
  return http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || '/').split('?')[0]);
    let f = path.resolve(SERVE, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
    if (!f.startsWith(SERVE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; res.end('404'); return; }
    res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  });
}

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'LULUS' : 'GAGAL'}  ${name}${detail ? '  ' + detail : ''}`); };

async function openPage(browser, { reduced = false, width = 390, height = 844, port, injectCss = true }) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));
  await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'load' });
  await page.waitForTimeout(2000);
  const linked = await page.evaluate(() => [...document.styleSheets].some((s) => (s.href || '').includes('home-scroll-fx')));
  if (!linked && injectCss && fs.existsSync(CSS_FILE)) await page.addStyleTag({ path: CSS_FILE });
  await page.waitForTimeout(300);
  return { ctx, page, errors, linked };
}

async function main() {
  if (!fs.existsSync(CSS_FILE)) throw new Error('css/home-scroll-fx.css tidak ditemukan');
  const server = serve();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: findBrowser(), headless: true });

  try {
    // ---- 1. Mode normal, ponsel 390 ----
    const { ctx, page, errors, linked } = await openPage(browser, { port });
    console.log(`CSS ${linked ? 'sudah di-link di index.html' : 'belum di-link; disisipkan dari css/home-scroll-fx.css untuk uji'}`);
    check('Peramban mendukung animation-timeline: view()', await page.evaluate(() => CSS.supports('animation-timeline: view()')));

    // Tata letak tidak berubah oleh CSS animasi
    const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, sh: document.documentElement.scrollHeight }));
    check('Tidak ada scroll horizontal', dims.sw <= dims.vw, `scrollWidth ${dims.sw} / lebar ${dims.vw}`);
    const shOff = await page.evaluate(() => {
      const sheet = [...document.styleSheets].find((s) => (s.href || '').includes('home-scroll-fx')) || [...document.styleSheets].reverse().find((s) => !s.href);
      if (!sheet) return null; sheet.disabled = true; const h = document.documentElement.scrollHeight; sheet.disabled = false; return h;
    });
    check('Tinggi halaman sama dengan/tanpa CSS animasi', shOff === null || shOff === dims.sh, `${shOff} vs ${dims.sh}`);

    // Prasyarat scroller: judul tidak boleh berada di dalam scroll container selain viewport
    for (const sel of HEADINGS) {
      const bad = await page.evaluate((s) => {
        const e = document.querySelector(s); if (!e) return null; const out = [];
        for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
          const o = getComputedStyle(p); const v = `${o.overflowX}/${o.overflowY}`;
          if (/hidden|auto|scroll/.test(v)) out.push((p.id ? '#' + p.id : '.' + String(p.className).split(/\s+/)[0]) + ' [' + v + ']');
        }
        return out;
      }, sel);
      if (bad === null) { console.log(`LEWATI ${sel} (tidak ada di halaman)`); continue; }
      check(`Scroller judul ${sel} = viewport`, bad.length === 0, bad.join(', '));
    }

    // Judul: penuh di tengah layar, memudar saat mendekati header
    for (const sel of HEADINGS) {
      const exists = await page.$(sel); if (!exists) continue;
      const y = await page.evaluate((s) => document.querySelector(s).getBoundingClientRect().top + scrollY, sel);
      const read = async (top) => { await page.evaluate((v) => window.scrollTo(0, v), Math.max(0, y - top)); await page.waitForTimeout(220);
        return page.evaluate((s) => Number(getComputedStyle(document.querySelector(s)).opacity), sel); };
      const mid = await read(380); const near = await read(95);
      check(`Judul ${sel}: penuh di tengah, memudar dekat header`, mid > 0.98 && near < 0.8, `tengah ${mid.toFixed(2)}, dekat header ${near.toFixed(2)}`);
    }

    // Carousel momen: kartu yang mengintip mengecil, kartu utama penuh
    if (await page.$(CAROUSEL_CARDS)) {
      await page.evaluate(() => { const e = document.getElementById('momentsCarousel'); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 200); e.scrollLeft = 0; });
      await page.waitForTimeout(400);
      const sc = await page.evaluate((s) => [...document.querySelectorAll(s)].map((c) => { const v = getComputedStyle(c).scale; return v === 'none' ? 1 : Number(v); }), CAROUSEL_CARDS);
      check('Carousel momen: kartu pertama penuh, kartu yang mengintip mengecil', sc[0] > 0.99 && sc.slice(1).some((v) => v < 0.97), `scale ${sc.map((v) => v.toFixed(2)).join(', ')}`);
    } else console.log('LEWATI carousel momen (tidak ada kartu)');

    // Hanya properti yang aman untuk compositor
    const props = await page.evaluate(() => {
      const set = new Set(); let n = 0;
      document.querySelectorAll('#pane-home *').forEach((el) => el.getAnimations().forEach((a) => {
        if (a.timeline && a.timeline.constructor.name === 'ViewTimeline' && /^fx-/.test(a.animationName || '')) { n++; a.effect.getKeyframes().forEach((k) => Object.keys(k).forEach((p) => set.add(p))); }
      }));
      return { n, props: [...set] };
    });
    check('Animasi fx-* hanya memakai opacity/translate/scale/rotate', props.props.every((p) => COMPOSITOR_OK.has(p)), props.props.join(', '));
    check('Jumlah animasi berbasis gulir terkendali (<= 80)', props.n <= 80, `${props.n} animasi`);
    check('Tidak ada galat JavaScript', errors.length === 0, errors.join(' | '));
    await ctx.close();

    // ---- 2. Gerak dikurangi ----
    const r = await openPage(browser, { port, reduced: true });
    const fx = await r.page.evaluate(() => { let n = 0; document.querySelectorAll('#pane-home *').forEach((el) => el.getAnimations().forEach((a) => { if (/^fx-/.test(a.animationName || '')) n++; })); return n; });
    check('prefers-reduced-motion: tidak ada animasi fx-*', fx === 0, `${fx} animasi`);
    const op = await r.page.evaluate((hs) => hs.map((s) => { const e = document.querySelector(s); return e ? Number(getComputedStyle(e).opacity) : 1; }), HEADINGS);
    check('prefers-reduced-motion: semua judul opacity 1', op.every((v) => v === 1), op.join(', '));
    await r.ctx.close();

    // ---- 3. Lebar ponsel lain ----
    for (const w of [360, 430]) {
      const x = await openPage(browser, { port, width: w, height: 800 });
      const d = await x.page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      check(`Tanpa scroll horizontal di ${w}px`, d[0] <= d[1], `${d[0]}/${d[1]}`);
      await x.ctx.close();
    }
  } finally {
    await browser.close(); server.close();
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} pemeriksaan lulus`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

