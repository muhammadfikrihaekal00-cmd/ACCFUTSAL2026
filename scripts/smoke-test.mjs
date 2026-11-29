import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.EDGE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Tidak ditemukan browser Chrome/Edge untuk menjalankan smoke test Playwright.');
}

function createDistServer() {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml'
  };

  return http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    let full = path.resolve(DIST, rel);
    if (!full.startsWith(DIST) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      // Clean SPA routes fallback to index.html, while blocking sensitive non-dist paths
      const isSensitive = /\.(sql|md|ps1|env)$/i.test(reqPath) || reqPath.startsWith('/supabase');
      if (!isSensitive && !path.extname(reqPath)) {
        full = path.join(DIST, 'index.html');
      } else {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
    }
    res.setHeader('Content-Type', mime[path.extname(full)] || 'application/octet-stream');
    fs.createReadStream(full).pipe(res);
  });
}

function buildSeedFixtures() {
  const makeTeam = (id, name, shortName, category, group) => ({
    id,
    name,
    short_name: shortName,
    group_letter: group,
    badge_color: '#10b981',
    city: 'Maros',
    official_coach: 'Pelatih Test',
    official_manager: 'Manajer Test',
    official_medic: '',
    official_jersey_home: 'Hijau',
    official_jersey_away: 'Putih',
    players: []
  });

  const teams = [
    // SMP Groups A, B, C, D (complete tree through Champion Podium)
    makeTeam('SMP_A1', 'SMPN 1 Maros', 'SMP1', 'SMP', 'A'),
    makeTeam('SMP_A2', 'MTs Al-Fayyadh', 'MTF', 'SMP', 'A'),
    makeTeam('SMP_A3', 'SMPIT Darul', 'SMPIT', 'SMP', 'A'),
    makeTeam('SMP_B1', 'SMPN 2 Turikale', 'SMP2', 'SMP', 'B'),
    makeTeam('SMP_B2', 'MTs Negeri 1', 'MTSN1', 'SMP', 'B'),
    makeTeam('SMP_C1', 'SMPN 3 Mandai', 'SMP3', 'SMP', 'C'),
    makeTeam('SMP_C2', 'MTs Negeri 2', 'MTSN2', 'SMP', 'C'),
    makeTeam('SMP_D1', 'SMPN 4 Bantimurung', 'SMP4', 'SMP', 'D'),
    makeTeam('SMP_D2', 'SMP Islam Terpadu', 'SMPIS', 'SMP', 'D'),
    // SD teams (strict category isolation check)
    makeTeam('SD_A1', 'SDIT Qurrata', 'SDITQ', 'SD', 'A'),
    makeTeam('SD_A2', 'SDN 10 Maros', 'SDN10', 'SD', 'A')
  ];

  const teamMeta = {};
  for (const t of teams) {
    const cat = t.id.startsWith('SD_') ? 'SD' : 'SMP';
    teamMeta[t.id] = { category: cat, instansi: t.name };
  }

  const matches = [
    // SMP Group A: SMP_A1 beats SMP_A2 (3-1), draws SMP_A3 (2-2) => 4 pts GD +2
    // SMP_A2 beats SMP_A3 (4-1) => 3 pts GD +1; SMP_A3 => 1 pt GD -3
    {
      id: 'GA_1_SMP', stage: 'group', group_letter: 'A',
      round_name: 'Penyisihan Grup A', home_id: 'SMP_A1', away_id: 'SMP_A2',
      home_score: 3, away_score: 1, status: 'finished', date: '22 Nov 2026', time: '08:00'
    },
    {
      id: 'GA_2_SMP', stage: 'group', group_letter: 'A',
      round_name: 'Penyisihan Grup A', home_id: 'SMP_A1', away_id: 'SMP_A3',
      home_score: 2, away_score: 2, status: 'finished', date: '23 Nov 2026', time: '08:00'
    },
    {
      id: 'GA_3_SMP', stage: 'group', group_letter: 'A',
      round_name: 'Penyisihan Grup A', home_id: 'SMP_A2', away_id: 'SMP_A3',
      home_score: 4, away_score: 1, status: 'finished', date: '24 Nov 2026', time: '08:00'
    },
    // SMP Groups B, C, D finished
    {
      id: 'GB_1_SMP', stage: 'group', group_letter: 'B',
      round_name: 'Penyisihan Grup B', home_id: 'SMP_B1', away_id: 'SMP_B2',
      home_score: 2, away_score: 0, status: 'finished', date: '22 Nov 2026', time: '09:00'
    },
    {
      id: 'GC_1_SMP', stage: 'group', group_letter: 'C',
      round_name: 'Penyisihan Grup C', home_id: 'SMP_C1', away_id: 'SMP_C2',
      home_score: 3, away_score: 1, status: 'finished', date: '22 Nov 2026', time: '10:00'
    },
    {
      id: 'GD_1_SMP', stage: 'group', group_letter: 'D',
      round_name: 'Penyisihan Grup D', home_id: 'SMP_D1', away_id: 'SMP_D2',
      home_score: 1, away_score: 0, status: 'finished', date: '22 Nov 2026', time: '11:00'
    },
    // QF1..QF4 finished (QF1 via Penalty Shootout: SMP_A1 2 (4) vs SMP_B2 2 (3))
    {
      id: 'QF1_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Perempat Final 1', home_id: 'SMP_A1', away_id: 'SMP_B2',
      home_placeholder: 'Juara Grup A', away_placeholder: 'Runner-up Grup B',
      home_score: 2, away_score: 2, penalty_home_score: 4, penalty_away_score: 3,
      penalty_winner: 'SMP_A1', status: 'finished', date: '27 Nov 2026', time: '08:00 - 08:45 WITA'
    },
    {
      id: 'QF2_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Perempat Final 2', home_id: 'SMP_B1', away_id: 'SMP_A2',
      home_placeholder: 'Juara Grup B', away_placeholder: 'Runner-up Grup A',
      home_score: 2, away_score: 0, status: 'finished', date: '27 Nov 2026', time: '09:00 - 09:45 WITA'
    },
    {
      id: 'QF3_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Perempat Final 3', home_id: 'SMP_C1', away_id: 'SMP_D2',
      home_placeholder: 'Juara Grup C', away_placeholder: 'Runner-up Grup D',
      home_score: 3, away_score: 1, status: 'finished', date: '27 Nov 2026', time: '10:00 - 10:45 WITA'
    },
    {
      id: 'QF4_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Perempat Final 4', home_id: 'SMP_D1', away_id: 'SMP_C2',
      home_placeholder: 'Juara Grup D', away_placeholder: 'Runner-up Grup C',
      home_score: 2, away_score: 1, status: 'finished', date: '27 Nov 2026', time: '11:00 - 11:45 WITA'
    },
    // SF1_SMP & SF2_SMP finished -> populate FINAL_SMP & 3RD_SMP organically
    {
      id: 'SF1_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Semifinal 1', home_id: 'SMP_A1', away_id: 'SMP_C1',
      home_placeholder: 'Pemenang QF 1', away_placeholder: 'Pemenang QF 3',
      home_score: 3, away_score: 0, status: 'finished', date: '28 Nov 2026', time: '14:00 - 14:50 WITA'
    },
    {
      id: 'SF2_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Semifinal 2', home_id: 'SMP_B1', away_id: 'SMP_D1',
      home_placeholder: 'Pemenang QF 2', away_placeholder: 'Pemenang QF 4',
      home_score: 2, away_score: 1, status: 'finished', date: '28 Nov 2026', time: '15:00 - 15:50 WITA'
    },
    // Finished FINAL_SMP & 3RD_SMP to verify Champion Podium visibility & contrast
    {
      id: 'FINAL_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Grand Final', home_id: 'SMP_A1', away_id: 'SMP_B1',
      home_placeholder: 'Pemenang Semifinal 1', away_placeholder: 'Pemenang Semifinal 2',
      home_score: 3, away_score: 1, status: 'finished', date: '29 Nov 2026', time: '17:00 - 18:00 WITA'
    },
    {
      id: '3RD_SMP', stage: 'knockout', group_letter: null,
      round_name: 'Perebutan Juara 3', home_id: 'SMP_C1', away_id: 'SMP_D1',
      home_placeholder: 'Kalah Semifinal 1', away_placeholder: 'Kalah Semifinal 2',
      home_score: 2, away_score: 0, status: 'finished', date: '29 Nov 2026', time: '16:00 - 16:50 WITA'
    },
    // SD Group A: SD_A1 beats SD_A2 (5-0)
    {
      id: 'GA_1_SD', stage: 'group', group_letter: 'A',
      round_name: 'Penyisihan Grup A', home_id: 'SD_A1', away_id: 'SD_A2',
      home_score: 5, away_score: 0, status: 'finished', date: '22 Nov 2026', time: '10:00'
    }
  ];

  const tournamentConfig = [
    {
      id: 'config_main',
      tournament_name: 'Al-Fayyadh Champions Cup 2026',
      sub_title: 'Turnamen Futsal Antar-Sekolah & Pesantren',
      venue: "GOR Ma'had Al-Fayyadh, Maros",
      dates: '22 - 29 November 2026',
      running_announcement: 'Selamat Datang di ACC 2026'
    },
    {
      id: 'team_meta_registry',
      rules_text: JSON.stringify(teamMeta)
    }
  ];

  return { teams, matches, tournamentConfig };
}

async function run() {
  console.log('1) Building dist/ via npm run build...');
  execFileSync(process.execPath, ['build.mjs'], { stdio: 'inherit' });

  const exePath = findBrowserExecutable();
  console.log('2) Launching headless browser:', exePath);

  const server = createDistServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch({
    executablePath: exePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu']
  });

  const requestedUrls = [];
  const upsertedConfigPayloads = [];
  const pageErrors = [];
  const fixtures = buildSeedFixtures();

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();

    page.on('pageerror', err => pageErrors.push(err.message));
    page.on('request', req => requestedUrls.push(req.url()));

    // Stub Google Fonts cleanly so offline/sandboxed smoke runs stay instantaneous
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.route('https://fonts.gstatic.com/**', route => route.fulfill({ status: 204, body: '' }));

    // Intercept all Supabase calls (0 live network/DB side effects)
    await page.route('https://*.supabase.co/**', async route => {
      const req = route.request();
      const url = new URL(req.url());
      const method = req.method();

      if (url.pathname.startsWith('/auth/v1/token')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'mock-jwt-smoke-token',
            token_type: 'bearer',
            expires_in: 3600,
            refresh_token: 'mock-refresh-token',
            user: { id: 'smoke-admin-1', aud: 'authenticated', role: 'authenticated', email: 'panitia@acc.test' }
          })
        });
      }
      if (url.pathname.startsWith('/auth/v1/user')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ id: 'smoke-admin-1', aud: 'authenticated', role: 'authenticated', email: 'panitia@acc.test' })
        });
      }
      if (url.pathname === '/rest/v1/rpc/is_admin') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: 'true' });
      }
      if (url.pathname === '/rest/v1/teams') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtures.teams) });
      }
      if (url.pathname === '/rest/v1/matches') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtures.matches) });
      }
      if (url.pathname === '/rest/v1/tournament_config') {
        if (method === 'POST' || method === 'PATCH') {
          const body = req.postDataJSON();
          upsertedConfigPayloads.push(body);
          return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(Array.isArray(body) ? body : [body]) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtures.tournamentConfig) });
      }
      if (url.pathname === '/rest/v1/moments' || url.pathname === '/rest/v1/sponsors') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.app && window.app.store && window.app.store.data));
    // Wait briefly for initial remote sync to apply seeded fixtures
    await page.waitForFunction(() => (window.app.store.data.teams || []).some(t => t.id === 'SMP_A1'), { timeout: 6000 });

    // TEST 1: admin.js MUST NOT be loaded for ordinary visitors on initial load
    const adminLoadedInitially = requestedUrls.some(u => u.includes('/js/admin.js'));
    assert.equal(adminLoadedInitially, false, 'admin.js tidak boleh dimuat saat halaman awal dibuka pengunjung biasa');
    console.log('✓ Lazy-load check: admin.js skipped for guest initial visit');

    // TEST 2: Footer full-bleed layout, Kotak Saran separate box, & Suggestion Promo notif jump
    const layoutMetrics = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const footer = document.getElementById('homeFooterSection');
      const saran = document.getElementById('homeSaranSection');
      const logo = document.querySelector('#homeFooterContent .home-footer-logo');
      const fRect = footer.getBoundingClientRect();
      const sRect = saran.getBoundingClientRect();
      const lRect = logo.getBoundingClientRect();
      return {
        vw,
        footerInMain: Boolean(footer.closest('main')),
        saranInMain: Boolean(saran.closest('main')),
        footerLeft: Math.round(fRect.left),
        footerWidth: Math.round(fRect.width),
        saranWidth: Math.round(sRect.width),
        logoWidth: Math.round(lRect.width),
        footerContactHref: document.querySelector('#homeFooterContent .home-footer-contact-list a[href*="wa.me"]')?.getAttribute('href') || '',
        footerContactTarget: document.querySelector('#homeFooterContent .home-footer-contact-list a[href*="wa.me"]')?.getAttribute('target') || ''
      };
    });
    assert.equal(layoutMetrics.saranInMain, true, 'Kotak Saran berada di dalam <main> sebagai box sendiri');
    assert.equal(layoutMetrics.footerInMain, false, 'Footer berada di luar <main>');
    assert.equal(layoutMetrics.footerLeft, 0, 'Footer mulai tepat di tepi kiri viewport');
    assert.equal(layoutMetrics.footerWidth, layoutMetrics.vw, 'Footer penuh 100% lebar viewport tanpa space kiri/kanan');
    assert(layoutMetrics.saranWidth < layoutMetrics.footerWidth, 'Kotak Saran tampil sebagai box tersendiri lebih ramping dari footer full-bleed');
    assert(layoutMetrics.logoWidth >= 88, `Logo awal footer harus besar (${layoutMetrics.logoWidth}px)`);
    assert(layoutMetrics.footerContactHref.startsWith('https://wa.me/6285933228817?text='), `Nomor Hubungi Kami di footer harus link wa.me bertemplate chat (got ${layoutMetrics.footerContactHref})`);
    assert.equal(layoutMetrics.footerContactTarget, '_blank', 'Link WhatsApp footer terbuka di tab/aplikasi baru');

    // Verify 8 PPT slide sections: boxless stats, full-width Momen header (left title / right arrows), & clean section gaps
    const slideLayoutCheck = await page.evaluate(() => {
      const statPill = document.querySelector('#homeStatsShowcase .stat-pill');
      const csPill = statPill ? getComputedStyle(statPill) : null;
      const mRow = document.querySelector('#accMomentsContainer .moments-header-row');
      const mTitle = document.querySelector('#accMomentsContainer .moments-title-wrap');
      const mCtrl = document.querySelector('#accMomentsContainer .moments-controls-wrap');
      const mSec = document.getElementById('accMomentsContainer');
      const rRow = mRow ? mRow.getBoundingClientRect() : null;
      const rTitle = mTitle ? mTitle.getBoundingClientRect() : null;
      const rCtrl = mCtrl ? mCtrl.getBoundingClientRect() : null;
      const rSec = mSec ? mSec.getBoundingClientRect() : null;
      const slideIds = ['homeHeroFullscreen', 'homeStatsShowcase', 'homeChampionsSection', 'accMomentsContainer', 'sponsorsShowcaseBar', 'homeSaranSection'];
      const gaps = [];
      for (let i = 0; i < slideIds.length - 1; i++) {
        const a = document.getElementById(slideIds[i]).getBoundingClientRect();
        const b = document.getElementById(slideIds[i + 1]).getBoundingClientRect();
        gaps.push(Math.round(b.top - a.bottom));
      }
      return {
        pillBg: csPill?.backgroundColor,
        pillBorder: csPill?.borderTopWidth,
        pillShadow: csPill?.boxShadow,
        rowWidthRatio: rRow && rSec ? rRow.width / rSec.width : 0,
        leftGap: rRow && rTitle ? Math.abs(rTitle.left - rRow.left) : 999,
        rightGap: rRow && rCtrl ? Math.abs(rRow.right - rCtrl.right) : 999,
        gaps
      };
    });
    assert.equal(slideLayoutCheck.pillBg, 'rgba(0, 0, 0, 0)', 'Statistik Penyelenggaraan tanpa background box');
    assert.equal(slideLayoutCheck.pillBorder, '0px', 'Statistik Penyelenggaraan tanpa border box');
    assert.equal(slideLayoutCheck.pillShadow, 'none', 'Statistik Penyelenggaraan tanpa shadow box');
    assert(slideLayoutCheck.rowWidthRatio >= 0.88, `Header Momen harus melebar penuh (${slideLayoutCheck.rowWidthRatio.toFixed(2)})`);
    assert(slideLayoutCheck.leftGap <= 4, `Judul Momen rata kiri penuh (gap=${slideLayoutCheck.leftGap})`);
    assert(slideLayoutCheck.rightGap <= 4, `Panah kanan-kiri Momen rata kanan penuh (gap=${slideLayoutCheck.rightGap})`);
    for (const g of slideLayoutCheck.gaps) {
      assert(g >= 30, `Harus ada jarak bersih antar section (got ${g}px)`);
    }

    // Verify Visual 3D Cylinder Podium sits directly below Statistik Penyelenggaraan & shows SMP winners + SD pending + Partial state
    const champsCheck = await page.evaluate(() => {
      const statsEl = document.getElementById('homeStatsShowcase');
      const champsEl = document.getElementById('homeChampionsSection');
      const momentsEl = document.getElementById('accMomentsContainer');
      const podium = document.querySelector('#homeChampionsContainer ol.hc-podium');
      const steps = Array.from(podium ? podium.querySelectorAll(':scope > li.hc-step') : []);
      const s1 = steps[0], s2 = steps[1], s3 = steps[2];
      const r1 = s1?.querySelector('.hc-pillar')?.getBoundingClientRect();
      const r2 = s2?.querySelector('.hc-pillar')?.getBoundingClientRect();
      const r3 = s3?.querySelector('.hc-pillar')?.getBoundingClientRect();
      const logos = Array.from(podium ? podium.querySelectorAll('.hc-logo') : []).map(el => {
        const b = el.getBoundingClientRect();
        return { tag: el.tagName, w: Math.round(b.width), h: Math.round(b.height) };
      });
      const csChamps = champsEl ? getComputedStyle(champsEl) : null;
      return {
        orderStatsToChamps: Boolean(statsEl && champsEl && (statsEl.compareDocumentPosition(champsEl) & Node.DOCUMENT_POSITION_FOLLOWING)),
        orderChampsToMoments: Boolean(champsEl && momentsEl && (champsEl.compareDocumentPosition(momentsEl) & Node.DOCUMENT_POSITION_FOLLOWING)),
        domRanks: steps.map(el => el.classList.contains('is-1') ? 1 : el.classList.contains('is-2') ? 2 : 3),
        visualX: { x2: r2?.left || 0, x1: r1?.left || 0, x3: r3?.left || 0 },
        pillarHeights: { h1: r1?.height || 0, h2: r2?.height || 0, h3: r3?.height || 0 },
        hasLaurelUse: Boolean(s1?.querySelector('svg.hc-laurel use[href="#acc-laurel"]')),
        logos,
        isPending: podium ? podium.classList.contains('is-pending') : true,
        smpText: podium ? podium.textContent : '',
        nodeCount: champsEl ? champsEl.querySelectorAll('*').length : 999,
        padTop: csChamps ? parseFloat(csChamps.paddingTop) : 0,
        padBottom: csChamps ? parseFloat(csChamps.paddingBottom) : 0
      };
    });
    assert.equal(champsCheck.orderStatsToChamps, true, '#homeChampionsSection berada setelah #homeStatsShowcase');
    assert.equal(champsCheck.orderChampsToMoments, true, '#homeChampionsSection berada sebelum #accMomentsContainer');
    assert.deepEqual(champsCheck.domRanks, [1, 2, 3], 'Urutan DOM podium tetap 1 -> 2 -> 3 untuk pembaca layar');
    assert(champsCheck.visualX.x2 < champsCheck.visualX.x1 && champsCheck.visualX.x1 < champsCheck.visualX.x3, 'Urutan visual CSS podium harus 2 (kiri) - 1 (tengah) - 3 (kanan)');
    assert(champsCheck.pillarHeights.h1 > champsCheck.pillarHeights.h2 && champsCheck.pillarHeights.h2 > champsCheck.pillarHeights.h3, 'Tinggi silinder harus 1 > 2 > 3');
    assert.equal(champsCheck.hasLaurelUse, true, 'Pilar Juara 1 memiliki simbol daun salam SVG sprite (#acc-laurel)');
    assert.equal(champsCheck.isPending, false, 'Kategori SMP sudah memiliki juara');
    assert(champsCheck.smpText.includes('SMPN 1 Maros') && champsCheck.smpText.includes('SMPN 2 Turikale') && champsCheck.smpText.includes('SMPN 3 Mandai'), 'Juara 1, 2, dan 3 SMP tampil lengkap pada podium');
    assert.equal(champsCheck.logos.length, 3, 'Harus ada 3 logo pada podium');
    for (const lg of champsCheck.logos) {
      assert(Math.abs(lg.w - lg.h) <= 1, `Logo podium harus bulat 1:1 (got ${lg.w}x${lg.h})`);
      assert(Math.abs(lg.w - champsCheck.logos[0].w) <= 1, `Ukuran semua logo podium harus seragam di desktop (${lg.w} vs ${champsCheck.logos[0].w})`);
    }
    assert(champsCheck.nodeCount <= 45, `Jumlah node DOM section Podium harus ringan (got ${champsCheck.nodeCount})`);
    assert(champsCheck.padTop >= 50 && champsCheck.padBottom >= 50, `Padding vertikal antar section harus lega (got top=${champsCheck.padTop}, bottom=${champsCheck.padBottom})`);

    // Switch to SD category -> verify pending state ("Belum ditentukan" + circular ? on visible cylinders)
    await page.click('#homePodiumCategorySwitch button[data-podium-cat="SD"]');
    const sdPendingCheck = await page.evaluate(() => {
      const podium = document.querySelector('#homeChampionsContainer ol.hc-podium');
      const empties = podium ? podium.querySelectorAll('.hc-logo-empty').length : 0;
      const pillars = podium ? podium.querySelectorAll('.hc-pillar').length : 0;
      const b = podium ? podium.getBoundingClientRect() : null;
      return {
        cat: podium?.dataset.champCategory,
        isPending: podium?.classList.contains('is-pending'),
        empties,
        pillars,
        width: b?.width || 0,
        text: podium?.textContent || '',
        overflowDesktop: document.documentElement.scrollWidth > document.documentElement.clientWidth
      };
    });
    assert.equal(sdPendingCheck.cat, 'SD');
    assert.equal(sdPendingCheck.isPending, true, 'Kategori SD bertanda is-pending sebelum final selesai');
    assert.equal(sdPendingCheck.empties, 3, 'Keadaan belum ada juara menampilkan 3 placeholder tanda tanya');
    assert.equal(sdPendingCheck.pillars, 3, 'Silinder podium tetap tampil saat juara belum ditentukan');
    assert(sdPendingCheck.text.includes('Belum ditentukan'), 'Teks "Belum ditentukan" tampil di posisi juara kosong');
    assert.equal(sdPendingCheck.overflowDesktop, false, 'Tidak ada horizontal scroll di desktop');

    // Mobile responsive check (360px wide) + Partial winner check
    await page.setViewportSize({ width: 360, height: 780 });
    await page.click('#homePodiumCategorySwitch button[data-podium-cat="SMP"]');
    const mobilePodiumCheck = await page.evaluate(() => {
      const html = document.documentElement;
      const steps = Array.from(document.querySelectorAll('#homeChampionsContainer .hc-step'));
      const r1 = steps[0]?.querySelector('.hc-pillar')?.getBoundingClientRect();
      const r2 = steps[1]?.querySelector('.hc-pillar')?.getBoundingClientRect();
      const r3 = steps[2]?.querySelector('.hc-pillar')?.getBoundingClientRect();
      const logos = Array.from(document.querySelectorAll('#homeChampionsContainer .hc-logo')).map(el => {
        const b = el.getBoundingClientRect();
        return { w: Math.round(b.width), h: Math.round(b.height) };
      });
      return {
        scrollW: html.scrollWidth,
        clientW: html.clientWidth,
        x2: r2?.left || 0, x1: r1?.left || 0, x3: r3?.left || 0,
        logos
      };
    });
    assert(mobilePodiumCheck.scrollW <= mobilePodiumCheck.clientW, `Podium mobile 360px tidak boleh memicu horizontal scroll (${mobilePodiumCheck.scrollW} > ${mobilePodiumCheck.clientW})`);
    assert(mobilePodiumCheck.x2 < mobilePodiumCheck.x1 && mobilePodiumCheck.x1 < mobilePodiumCheck.x3, 'Di mobile 360px urutan visual tetap 2-1-3 sejajar');
    for (const lg of mobilePodiumCheck.logos) {
      assert(Math.abs(lg.w - lg.h) <= 1, `Logo podium mobile 360px tetap bulat 1:1 (got ${lg.w}x${lg.h})`);
      assert(Math.abs(lg.w - mobilePodiumCheck.logos[0].w) <= 1, `Ukuran semua logo podium mobile 360px harus seragam (${lg.w} vs ${mobilePodiumCheck.logos[0].w})`);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    console.log('✓ Layout check: 3D Cylinder Podium below stats (DOM 1-2-3 / visual 2-1-3, laurel, pending & mobile 360px) verified');

    // Verify Suggestion Promo Notification appears and clicking it scrolls directly to #homeSaranSection
    await page.waitForSelector('#saranPromoNotif.is-visible', { timeout: 4000 });
    await page.click('#saranPromoJumpBtn');
    await page.waitForFunction(() => document.getElementById('saranPromoNotif').hidden === true || !document.getElementById('saranPromoNotif').classList.contains('is-visible'));
    console.log('✓ Saran notification offer & jump-to-form verified');

    // TEST 3: Perhitungan Klasemen (SMP Group A) — scroll back to top / klik tab Klasemen
    await page.click('#homeFooterContent button[data-footer-tab="standings"]');
    await page.waitForSelector('#groupsStandingsContainer .standings-table');
    const smpStandings = await page.evaluate(() => {
      const rows = window.app.store.calculateGroupStandings('A', 'SMP');
      const domFirstTeam = document.querySelector('#groupsStandingsContainer .group-card:first-child tbody tr:first-child .td-team')?.textContent?.trim() || '';
      return {
        domFirstTeam,
        rows: rows.map(r => ({ id: r.team.id, name: r.team.name, mp: r.mp, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, gd: r.gd, pts: r.pts }))
      };
    });
    assert(smpStandings.domFirstTeam.includes('SMPN 1 Maros'), 'Tabel klasemen DOM menampilkan SMPN 1 Maros di peringkat 1');
    assert.equal(smpStandings.rows[0].id, 'SMP_A1', 'SMP_A1 peringkat 1 Grup A (4 pts: 1M 1S, GD +2)');
    assert.equal(smpStandings.rows[0].pts, 4);
    assert.equal(smpStandings.rows[0].gd, 2);
    assert.equal(smpStandings.rows[1].id, 'SMP_A2', 'SMP_A2 peringkat 2 Grup A (3 pts: 1M 1K, GD +1)');
    assert.equal(smpStandings.rows[1].pts, 3);
    assert.equal(smpStandings.rows[1].gd, 1);
    assert.equal(smpStandings.rows[2].id, 'SMP_A3', 'SMP_A3 peringkat 3 Grup A (1 pt: 1S 1K, GD -3)');
    assert.equal(smpStandings.rows[2].pts, 1);
    assert.equal(smpStandings.rows[2].gd, -3);
    console.log('✓ Standings calculation check passed (SMP Group A points & GD exact)');

    // TEST 4: Progres Bagan Knockout & Skor Penalti (SMP)
    await page.click('.nav-tabs button[data-tab="bracket"]');
    await page.waitForSelector('#bracketTree .bracket-match-card');
    const bracketCheck = await page.evaluate(() => {
      const tree = document.getElementById('bracketTree');
      const html = tree.innerHTML;
      const qfCard = tree.querySelector('[data-match-id="QF1_SMP"]');
      const sfCard = tree.querySelector('[data-match-id="SF1_SMP"]');
      const smallEls = qfCard ? qfCard.querySelectorAll('.bracket-score-val small').length : 0;
      return {
        hasEscapedSmall: html.includes('&lt;small'),
        qfText: qfCard ? qfCard.textContent : '',
        smallEls,
        sfText: sfCard ? sfCard.textContent : ''
      };
    });
    assert.equal(bracketCheck.hasEscapedSmall, false, 'Tidak boleh ada kode &lt;small tampil mentah di bagan');
    assert.equal(bracketCheck.smallEls, 2, 'Skor penalti home & away terender sebagai elemen <small> HTML asli');
    assert(bracketCheck.qfText.includes('FT (Pen. 4-3)'), 'Chip status FT (Pen. 4-3) tampil');
    assert(bracketCheck.sfText.includes('SMPN 1 Maros'), 'Pemenang adu penalti QF1 (SMPN 1 Maros) otomatis maju ke Semifinal 1');

    // Verify Champion Podium card has dark high-contrast surface (never cream background with white text!)
    const podiumContrast = await page.evaluate(() => {
      const card = document.querySelector('#bracketTree .bracket-champion-podium-card');
      const title = card?.querySelector('.champ-school-title');
      const label = card?.querySelector('.champ-podium-label');
      const tag = card?.querySelector('.champ-banner-tag');
      const silver = card?.querySelector('.champ-pill-silver');
      const bronze = card?.querySelector('.champ-pill-bronze');
      const parseRgb = (s) => (s || '').match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number) || [255, 255, 255];
      const relLum = ([r, g, b]) => {
        const toLin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
      };
      return {
        hasCard: Boolean(card),
        cardBg: card ? getComputedStyle(card).backgroundImage : '',
        titleColor: title ? getComputedStyle(title).color : '',
        labelColor: label ? getComputedStyle(label).color : '',
        tagBg: tag ? getComputedStyle(tag).backgroundColor : '',
        tagColor: tag ? getComputedStyle(tag).color : '',
        tagLumDiff: tag ? (relLum(parseRgb(getComputedStyle(tag).backgroundColor)) - relLum(parseRgb(getComputedStyle(tag).color))) : 0,
        silverColor: silver ? getComputedStyle(silver).color : '',
        bronzeColor: bronze ? getComputedStyle(bronze).color : ''
      };
    });
    assert.equal(podiumContrast.hasCard, true, 'Kartu podium juara tampil saat Final selesai');
    assert(!podiumContrast.cardBg.includes('rgb(255, 251, 235)'), 'Kartu podium juara tidak memakai latar krem terang');
    assert.equal(podiumContrast.titleColor, 'rgb(255, 255, 255)', 'Judul juara tampil putih tajam di latar gelap');
    assert(podiumContrast.tagLumDiff > 0.35, 'Badge BAGAN KHUSUS JUARA 1 berkontras gelap di atas emas');

    // Verify zero overlap between Center Column (Podium / Final / 3rd) and Semifinal 2 card
    // + verify Champion 1, 2, 3 names are not truncated with ellipsis
    const bracketGeometry = await page.evaluate(() => {
      const podium = document.querySelector('#bracketTree .bracket-champion-podium-card').getBoundingClientRect();
      const finalCard = document.querySelector('#bracketTree [data-match-id="FINAL_SMP"]').getBoundingClientRect();
      const thirdCard = document.querySelector('#bracketTree [data-match-id="3RD_SMP"]').getBoundingClientRect();
      const sf2Card = document.querySelector('#bracketTree [data-match-id="SF2_SMP"]').getBoundingClientRect();
      const j1 = document.querySelector('#bracketTree .champ-school-title');
      const j2 = document.querySelector('#bracketTree .champ-pill-silver');
      const j3 = document.querySelector('#bracketTree .champ-pill-bronze');
      return {
        podiumRight: Math.round(podium.right),
        finalRight: Math.round(finalCard.right),
        thirdRight: Math.round(thirdCard.right),
        sf2Left: Math.round(sf2Card.left),
        j1Truncated: j1 ? (j1.scrollWidth > j1.clientWidth + 1) : true,
        j2Truncated: j2 ? (j2.scrollWidth > j2.clientWidth + 1) : true,
        j3Truncated: j3 ? (j3.scrollWidth > j3.clientWidth + 1) : true,
        j2Top: j2 ? Math.round(j2.getBoundingClientRect().top) : 0,
        j3Top: j3 ? Math.round(j3.getBoundingClientRect().top) : 0
      };
    });
    assert(bracketGeometry.podiumRight < bracketGeometry.sf2Left, `Podium (${bracketGeometry.podiumRight}) tidak boleh menabrak SF2 (${bracketGeometry.sf2Left})`);
    assert(bracketGeometry.finalRight < bracketGeometry.sf2Left, `Grand Final (${bracketGeometry.finalRight}) tidak boleh tertutup SF2 (${bracketGeometry.sf2Left})`);
    assert(bracketGeometry.thirdRight < bracketGeometry.sf2Left, `Juara 3 (${bracketGeometry.thirdRight}) tidak boleh menabrak SF2 (${bracketGeometry.sf2Left})`);
    assert.equal(bracketGeometry.j1Truncated, false, 'Nama Juara 1 tampil utuh tanpa terpotong');
    assert.equal(bracketGeometry.j2Truncated, false, 'Nama Juara 2 tampil utuh tanpa terpotong');
    assert.equal(bracketGeometry.j3Truncated, false, 'Nama Juara 3 tampil utuh tanpa terpotong');
    assert(bracketGeometry.j3Top > bracketGeometry.j2Top, 'Pill Juara 2 & Juara 3 tersusun vertikal penuh lebar card');
    console.log('✓ Knockout bracket penalty rendering, winner advancement, full podium names & zero-overlap verified');

    // TEST 5: Filter Kategori SMP vs SD
    await page.evaluate(() => window.app.setCategory('SD'));
    const sdCheck = await page.evaluate(() => {
      const sdStandings = window.app.store.calculateGroupStandings('A', 'SD');
      const bracketHtml = document.getElementById('bracketTree')?.innerHTML || '';
      return {
        currentCategory: window.app.currentCategory,
        firstTeam: sdStandings[0]?.team?.id,
        firstPts: sdStandings[0]?.pts,
        hasSdHeader: bracketHtml.includes('KATEGORI SD'),
        leaksSmpTeam: bracketHtml.includes('SMPN 1 Maros')
      };
    });
    assert.equal(sdCheck.currentCategory, 'SD');
    assert.equal(sdCheck.firstTeam, 'SD_A1');
    assert.equal(sdCheck.firstPts, 3);
    assert.equal(sdCheck.hasSdHeader, true, 'Bagan berpindah ke kategori SD');
    assert.equal(sdCheck.leaksSmpTeam, false, 'Data tim SMP tidak bocor ke tampilan SD');
    console.log('✓ Category isolation check (SMP vs SD) passed');

    // TEST 6: Alur Login & Simpan Panitia (Lazy-Load admin.js -> Supabase Auth -> Edit & Save Footer)
    await page.evaluate(() => {
      window.app.switchTab('home');
      window.admin.openLoginModal();
    });
    await page.waitForSelector('#adminLoginModal.active', { timeout: 6000 });
    await page.waitForFunction(() => typeof window.admin.saveFooterConfig === 'function', { timeout: 6000 });

    await page.fill('#adminEmailInput', 'panitia@acc.test');
    await page.fill('#adminPasswordInput', 'PanitiaSecure2026!');
    await page.click('#btnSubmitSupabaseAuth');

    await page.waitForFunction(() => window.admin && window.admin.isAuthenticated === true, { timeout: 6000 });
    const adminUiVisible = await page.evaluate(() => {
      const btnAdmin = document.getElementById('btnOpenAdmin');
      const btnEditFooter = document.getElementById('btnEditHomeFooter');
      return {
        btnAdminShown: btnAdmin && getComputedStyle(btnAdmin).display !== 'none',
        btnEditFooterShown: btnEditFooter && getComputedStyle(btnEditFooter).display !== 'none'
      };
    });
    assert.equal(adminUiVisible.btnAdminShown, true, 'Tombol Mode Panitia muncul setelah login');
    assert.equal(adminUiVisible.btnEditFooterShown, true, 'Tombol Edit footer muncul setelah login');

    await page.click('#btnEditHomeFooter');
    await page.waitForSelector('#footerEditorModal.active');
    await page.fill('#footerBrandTitleInput', 'ACC Smoke Verified 2026');
    await page.click('#footerEditorForm button[type="submit"]');
    await page.waitForFunction(() => {
      const modal = document.getElementById('footerEditorModal');
      const footer = document.getElementById('homeFooterContent');
      return !modal.classList.contains('active') && footer.textContent.includes('ACC Smoke Verified 2026');
    }, { timeout: 6000 });

    const savedFooterRow = upsertedConfigPayloads.find(p => (Array.isArray(p) ? p[0] : p)?.id === 'home_footer_registry');
    assert(savedFooterRow, 'Perubahan footer Panitia dikirim ke endpoint tournament_config Supabase');
    console.log('✓ Admin login & save flow verified cleanly');

    // TEST 7: Mobile Quick Score Modal Tabs Visibility (Skor, Catatan Gol, Kartu, Foul)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => window.admin.openQuickScore('QF1_SMP'));
    await page.waitForSelector('#quickScoreModal.active', { timeout: 6000 });
    const qsMetrics = await page.evaluate(() => {
      const headerRect = document.querySelector('#quickScoreModal .modal-header').getBoundingClientRect();
      const navRect = document.querySelector('#quickScoreModal .qs-tabs-nav').getBoundingClientRect();
      const bodyRect = document.querySelector('#quickScoreModal .modal-body').getBoundingClientRect();
      const btns = ['score', 'goal', 'card', 'foul'].map(k => {
        const b = document.getElementById('qsTabBtn_' + k);
        const r = b.getBoundingClientRect();
        return { key: k, height: Math.round(r.height), width: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      });
      return {
        headerBottom: Math.round(headerRect.bottom),
        navTop: Math.round(navRect.top),
        navHeight: Math.round(navRect.height),
        navBottom: Math.round(navRect.bottom),
        bodyTop: Math.round(bodyRect.top),
        btns
      };
    });
    assert(qsMetrics.navHeight >= 44, `Tab bar Quick Score harus penuh >= 44px, bukan terjepit (${qsMetrics.navHeight}px)`);
    assert(qsMetrics.navTop >= qsMetrics.headerBottom - 2, 'Tab bar berada bersih di bawah modal header');
    assert(qsMetrics.navBottom <= qsMetrics.bodyTop + 2, 'Tab bar tidak tertutup area scroll modal body');
    for (const b of qsMetrics.btns) {
      assert(b.height >= 32, `Tombol tab ${b.key} harus penuh >= 32px (${b.height}px)`);
    }
    await page.click('#qsTabBtn_card');
    await page.waitForFunction(() => document.getElementById('qsPanel_card').style.display === 'block');
    await page.click('#qsTabBtn_foul');
    await page.waitForFunction(() => document.getElementById('qsPanel_foul').style.display === 'block');
    console.log('✓ Mobile Quick Score tabs (Skor, Gol, Kartu, Foul) unclipped & interactive');

    assert.equal(pageErrors.length, 0, `Ditemukan pageerror tak tertangani: ${pageErrors.join(' | ')}`);
    console.log('ALL_E2E_SMOKE_TESTS_PASSED');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

run().catch((err) => {
  console.error('SMOKE_TEST_FAILED:', err);
  process.exit(1);
});
