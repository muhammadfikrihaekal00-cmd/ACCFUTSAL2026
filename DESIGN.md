# Design System: ACC Al-Fayyadh Champions Cup 2026
**Project:** Portal Resmi Turnamen Futsal ACC 2026 (`ACCFUTSAL2026`)  
**Stack:** Vanilla HTML / CSS / JavaScript • Vercel • Supabase • GitHub  
**Audit Baseline:** Commit `5066297` (`css/styles.css` 186.5 KB + `css/acc-midnight-theme.css` 239.7 KB)

---

## 0. Ringkasan Audit Tampilan Saat Ini (Mengapa Terasa "AI Slop" & Kaku)

Audit kode pada `index.html`, `css/styles.css`, `css/acc-midnight-theme.css`, dan `js/app.js` menemukan 5 akar masalah utama:

1. **Overload Efek Kaca & Cahaya Neon (Ciri Khas Template AI):** `css/acc-midnight-theme.css` memuat **78 `box-shadow` berpendar warna**, **75 `backdrop-filter`**, **64 `filter: blur()`**, **8 elemen bola aura/cincin orbital (`.ambient-orb`)**, **11 animasi `infinite`**, serta **4 teks judul bergradien**. Alih-alih terasa seperti portal olahraga profesional, visualnya terlihat seperti template cyber-glass generik.
2. **Enam Warna Aksen Saling Berebut:** Sistem warna mencampur Royal Blue (`#1D4ED8`), Sky Cyan (`#38BDF8`), Amber Gold (`#F59E0B`), Emerald (`#10B981`), Crimson (`#EF4444`), dan sisa Purple (`#7C3AED` di `styles.css`), sehingga fokus mata hilang dan hierarki melemah.
3. **Banjir Emoji sebagai Pengganti Ikon:** Ditemukan **263 emoji di `index.html`** dan **247 emoji di `js/app.js`** (total **510 emoji** pada tombol, label, tab, dan judul). Ini adalah penanda kuat antarmuka buatan AI yang merusak konsistensi visual antar-perangkat.
4. **Tata Letak Simetris & Terkotak-kotak (Kaku):** Hero beranda (`#homeHeroFullscreen`) simetris rata tengah, statistik (`#homeStatsShowcase`) memakai 3 kotak kaca seragam, dan hampir semua section dibungkus kartu bulat besar (`26px`) dengan jarak antar-section yang tidak seragam (`margin-bottom: 80px`, `padding: 24px 28px`, `padding: 14px 12px`, `--space-section`).
5. **Font Monospace Tidak Termuat & Perang `!important`:** Variabel `--font-mono: 'JetBrains Mono', monospace` dipakai **20 kali** untuk angka skor/tabel, tetapi `JetBrains Mono` belum dimuat di `<link>` Google Fonts `index.html` sehingga angka jatuh ke font monospace bawaan browser. Di sisi CSS, `acc-midnight-theme.css` menimpa `styles.css` dengan **3.941 deklarasi `!important`** (ditambah 432 di `styles.css`).

---

## 1. Visual Theme & Atmosphere

**Konsep: Night Arena Editorial (GOR Futsal Malam Hari)**

Antarmuka yang tajam, atletis, dan terukur seperti siaran langsung pertandingan olahraga malam hari (terinspirasi papan skor editorial modern, bukan kartu kaca neon). Permukaan gelap arsitektural berpadu dengan satu aksen kuningan trofi yang terkalibrasi, garis tipis setajam garis lapangan, serta angka skor presisi tinggi.

- **Density:** **5/10 (Daily App Balanced)** di Beranda — lega dan mudah dipindai; naik terukur ke **7/10 (Crisp Scoreboard)** di tab Jadwal, Klasemen, dan Bagan Gugur agar data pertandingan padat tetap bersih tanpa terasa sesak.
- **Variance:** **7/10 (Offset Asymmetric)** di Beranda — komposisi editorial asimetris memecah kekakuan kartu seragam; disiplin grid Swiss pada tabel klasemen dan bagan.
- **Motion:** **6/10 (Fluid CSS + Weighted Tactile)** — animasi gulir ringan di thread compositor (`transform`, `opacity`) dan respons tekan yang berbobot, tanpa animasi dekoratif berulang yang mengganggu.

---

## 2. Color Palette & Roles

Satu temperatur netral gelap (*cool charcoal slate*) dari atas sampai bawah. **Maksimal 1 warna aksen utama** dengan saturasi di bawah 80%. Tidak ada hitam murni (`#000000`), tidak ada ungu/biru neon AI, tidak ada pendar warna luar.

### Permukaan & Teks Netral
- **Arena Pitch Obsidian (`#0B0E14`)** — Kanvas latar belakang utama portal (off-black dingin yang nyaman di mata di layar OLED maupun LCD, menggantikan `#000000` dan gradien radial ramai).
- **Floodlight Tunnel Slate (`#121620`)** — Latar section selang-seling (*alternating band*) agar perpindahan antar-section di Beranda terasa alami tanpa garis pemisah dekoratif.
- **Dugout Carbon (`#181D2A`)** — Permukaan kartu pertandingan, baris klasemen, kotak bagan, dan modal.
- **Bench Hover Graphite (`#202738`)** — Latar keadaan *hover* baris tabel, input aktif, dan tombol sekunder.
- **Chalkboard White (`#F3F5F8`)** — Teks judul utama, nama sekolah/tim, dan angka skor aktif (kontras > 14:1 terhadap `#0B0E14`).
- **Referee Slate (`#9BA3B5`)** — Teks deskripsi, metadata jadwal/lokasi, dan header kolom tabel (kontras > 6.8:1 terhadap `#0B0E14`).
- **Sideline Ash (`#687185`)** — Label tersier, catatan kaki, dan status nonaktif/placeholder.
- **Court Line Hairline (`rgba(243, 245, 248, 0.10)`)** — Garis tipis struktural `1px` untuk pemisah baris tabel, konektor bagan, dan batas kartu halus.
- **Court Line Strong (`rgba(243, 245, 248, 0.18)`)** — Batas tepi input saat fokus sekunder dan garis pemisah header/footer.

### Aksen Utama Tunggal (Saturasi < 80%)
- **Floodlight Brass (`#D99B26`)** *(HSL 39°, S: 71%, L: 50%)* — Satu-satunya warna aksen merek untuk tombol aksi utama (CTA), indikator tab aktif, cincin fokus keyboard, highlight pemenang di bagan, dan mahkota Juara 1.
- **Burnished Brass Press (`#BE841A`)** — Warna hover/tekan untuk tombol aksen utama.
- **Brass Tint Surface (`rgba(217, 155, 38, 0.12)`)** — Latar tipis untuk penanda baris pemenang atau chip informasi terpilih.

### Warna Semantik Olahraga (Ketat — Hanya untuk Makna Pertandingan)
*Dilarang digunakan sebagai warna dekoratif, tema section, atau gradien latar.*
- **Matchday Live Crimson (`#D64545`)** *(S: 64%)* — Khusus indikator status `LIVE` dan ikon Kartu Merah.
- **Referee Card Ochre (`#D4A72C`)** *(S: 66%)* — Khusus ikon Kartu Kuning.
- **Qualified Turf Sage (`#2E9E6B`)** *(S: 55%)* — Khusus garis penanda zona lolos klasemen (`border-left: 3px`) dan indikator status koneksi aktif.
- **Medali Podium (Khusus Tutup & Angka Podium Juara):**
  - Emas Podium: `#E0B244` ke `#C79320`
  - Perak Podium: `#D2D6DE` ke `#9FA6B5`
  - Perunggu Podium: `#C78852` ke `#9E6334`
- **Pembeda Kategori SMP / MTs vs SD / MI:** Gunakan kontras tipografi dan isi solid vs outline (`#D99B26` teks `#0B0E14` untuk aktif; transparan bergaris `Court Line Strong` untuk tidak aktif), bukan pasangan hijau neon vs biru cyan.

---

## 3. Typography Rules

Menggunakan 3 keluarga huruf yang jelas tugasnya. Tidak ada `Inter`, tidak ada font serif generik (`Times New Roman`, `Georgia`, `Garamond`), dan tidak ada font serif di tabel maupun dashboard.

- **Display / Judul — `Outfit` (600, 700, 800):**
  - Karakter geometris atletis dengan *letter-spacing* rapat (`-0.025em` untuk H1/H2, `-0.015em` untuk H3) dan `text-wrap: balance`.
  - Skala fluid terukur (tidak berteriak):
    - Hero H1: `clamp(2rem, 5.2vw, 3.5rem)`, `line-height: 1.08`, bobot `800`.
    - Section H2: `clamp(1.5rem, 3.6vw, 2.25rem)`, `line-height: 1.2`, bobot `700`.
    - Card / Group H3: `clamp(1.05rem, 2vw, 1.25rem)`, `line-height: 1.3`, bobot `700`.
  - Hierarki dibentuk lewat bobot huruf, ukuran proporsional, dan kontras warna (`#F3F5F8` vs `#9BA3B5`), **bukan** teks bergradien.
- **Body / UI — `Plus Jakarta Sans` (400, 500, 600, 700):**
  - Teks isi `1rem` (`16px`), `line-height: 1.6`, lebar baris maksimal `65ch` untuk berita, regulasi/juknis, dan deskripsi.
  - Label UI, nama tim, dan tombol minimal `0.875rem` (`14px`); metadata mikro (tanggal, grup, label kolom) minimal `0.75rem` (`12px`) dengan huruf kapital renggang (`letter-spacing: 0.08em`, `font-weight: 600`).
- **Scoreboard & Numeric — `JetBrains Mono` (500, 600, 700):**
  - **Wajib ditambahkan ke `<link>` Google Fonts di `index.html`** bersama `Outfit` dan `Plus Jakarta Sans`.
  - Wajib `font-variant-numeric: tabular-nums` pada seluruh skor pertandingan, jam/menit berjalan, angka statistik (`32`, `8`, `64`), klasemen (`Main`, `M`, `S`, `K`, `GM`, `GK`, `SG`, `Poin`), kode laga (`M_SMP_01`), dan adu penalti.

---

## 4. Component Stylings

### Ikonografi (Mengganti 510 Emoji)
- Seluruh emoji pada tombol, tab navigasi, badge, dan header diganti ikon vektor SVG monokrom bergaya garis `1.75px` (`stroke="currentColor"`, `fill="none"`) yang disatukan dalam satu `<svg>` sprite di `index.html` (memperluas pola `#acc-i-*` yang sudah ada).

### Tombol (*Buttons*)
- **Primary Button:** Sudut membulat halus (`10px`), latar solid Floodlight Brass (`#D99B26`), teks gelap Arena Pitch Obsidian (`#0B0E14`), bobot `700`, tinggi minimal `44px`. Tanpa bayangan cahaya luar. Saat ditekan (`:active`): bergeser vertikal `translateY(1px)` untuk umpan balik taktil, warna berubah ke `#BE841A`.
- **Secondary / Ghost Button:** Sudut membulat halus (`10px`), latar transparan atau Dugout Carbon (`#181D2A`), garis tepi `1px solid rgba(243, 245, 248, 0.18)`, teks Chalkboard White (`#F3F5F8`). Hover: latar naik ke Bench Hover Graphite (`#202738`).
- **Segmented Pill Switch (Kategori SMP / SD):** Wadah berbentuk pil (`9999px`) berlatar `#121620` dengan garis `1px` halus; tombol aktif solid `#D99B26` teks `#0B0E14`, tinggi minimal `44px`.

### Kartu & Wadah Data (*Cards & Containers*)
- Gunakan kartu **hanya** saat elevasi benar-benar memisahkan objek yang dapat diklik (kartu laga, kartu bagan, kartu momen, modal).
- Sudut membulat arsitektural (`14px` untuk kartu standar, `18px` untuk panel/modal besar — menggantikan sudut gelembung `26px`).
- Latar solid Dugout Carbon (`#181D2A`) dengan garis tepi `1px solid rgba(243, 245, 248, 0.10)`. Tanpa `backdrop-filter` pada daftar kartu.
- **Tata Letak Padat (Jadwal & Klasemen):** Ganti tumpukan kartu bersarang dengan pemisah garis atas `1px` (`Court Line Hairline`) dan ruang kosong terukur agar angka mudah dipindai.
- **Kedalaman (*Elevation*):** Hierarki utama dibangun dari beda kecerahan permukaan (`#0B0E14` → `#121620` → `#181D2A`). Bayangan lembut berwarna gelap netral (`0 16px 36px rgba(6, 9, 15, 0.48)`) hanya dipakai untuk modal, dropdown, dan header melayang — nol bayangan neon.

### Hero Beranda (*Editorial Broadcast Split*)
- **Desktop (`>= 981px`):** Komposisi asimetris 2 kolom (`7fr / 5fr`). Kolom kiri rata kiri berisi label edisi turnamen (tipografi bersih tanpa emoji), judul `H1` `Outfit`, satu kalimat konteks (`max-width: 52ch`), metadata lokasi & tanggal terstruktur, serta maksimal **satu CTA utama** (mis. menuju Jadwal Pertandingan). Kolom kanan menampilkan emblem ACC 2026 berlatar permukaan bersih dengan aksen garis lapangan tipis dan slot status pertandingan aktif.
- **Mobile (`< 768px`):** Runtuh ke satu kolom rata kiri yang bersih, emblem terukur di atas judul, judul + metadata terbaca penuh dalam satu layar (`min-height: calc(100svh - 68px)`), tanpa elemen tumpang tindih dan tanpa teks pengisi ("Scroll untuk jelajah" / panah memantul).

### Statistik Penyelenggaraan & Podium Juara
- **Statistik (`#homeStatsShowcase`):** Hilangkan 3 kotak kaca identik. Gunakan pita papan skor editorial asimetris dengan angka `JetBrains Mono` berukuran tegas (`32`, `8`, `64` — hanya data riil turnamen) yang dipisahkan garis tipis `1px` vertikal/horizontal di atas permukaan `Floodlight Tunnel Slate (#121620)`.
- **Podium Juara (`#homeChampionsSection`):** Pertahankan silinder 3D CSS murni (`2` kiri perak, `1` tengah emas + daun salam SVG, `3` kanan perunggu) dan emblem sekolah bebas bingkai berkontur tipis seragam (`aspect-ratio: 1`) di atas latar `Arena Pitch Obsidian (#0B0E14)`.

### Input, Formulir & Panel Panitia
- Label selalu berada **di atas** kotak input (`margin-bottom: 6px`, `0.8125rem`, `font-weight: 600`, `#9BA3B5`); teks bantuan opsional di bawah input; pesan galat inline berwarna `#D64545` di bawah input. Dilarang memakai *floating label*.
- Latar input `#121620`, garis `1px solid rgba(243, 245, 248, 0.18)`, sudut `10px`, tinggi minimal `44px`, cincin fokus `2px solid #D99B26` (`outline-offset: 2px`).

### Status Loading, Kosong & Galat
- **Loading:** *Skeleton shimmer* datar berbentuk baris tabel / kotak pertandingan sesuai dimensi asli (menggunakan `#181D2A` → `#202738`). Tanpa spinner melingkar generik.
- **Empty State:** Komposisi rapi dengan ilustrasi/ikon SVG monokrom, judul singkat, dan instruksi jelas (mis. podium menampilkan tanda `?` putus-putus dan "Belum ditentukan" tanpa merusak tinggi layout).
- **Error State:** Banner inline berbingkai kiri `3px solid #D64545` dengan latar `rgba(214, 69, 69, 0.10)` dan tombol coba ulang yang jelas.

---

## 5. Layout Principles & Spacing Scale

Satu sistem jarak tunggal untuk seluruh website (menghapus margin acak `80px` dan padding tidak konsisten):

| Token | Nilai | Fungsi |
|---|---|---|
| `--container-max` | `1240px` (`77.5rem`) | Lebar maksimum konten utama terpusat |
| `--space-section` | `clamp(3.5rem, 9vw, 6rem)` | Padding vertikal (`padding-block`) setiap section beranda — batas antar section memakai padding & beda warna permukaan, bukan `margin-bottom` acak |
| `--space-head-gap` | `clamp(1.5rem, 4vw, 2.5rem)` | Jarak antara header section dan konten utama |
| `--space-card` | `clamp(1rem, 2.5vw, 1.5rem)` | Padding internal kartu dan panel |
| `--space-gutter` | `clamp(1rem, 3vw, 1.5rem)` | Margin horizontal tepi layar |
| `--gap-sm` / `--gap-md` / `--gap-lg` | `8px` / `12px` / `20px` | Skala celah grid dan baris komponen |

**Aturan Grid & Responsif:**
- Utamakan **CSS Grid** dibandingkan kalkulasi persentase Flexbox (`calc()`).
- Tidak boleh ada elemen yang tumpang tindih (*overlapping*); setiap blok menempati zona ruang yang bersih.
- Section layar penuh memakai `min-height: 100svh` / `100dvh` — dilarang memakai `height: 100vh` tetap.
- **Di bawah `768px` (Mobile-First Collapse):** Seluruh tata letak multi-kolom (kecuali tabel klasemen yang di-scroll rapi dalam wadahnya dan silinder 3 pilar podium berbasis `cqw`) melebur menjadi 1 kolom. Nol *horizontal scroll* mulai lebar `320px`.
- Semua elemen interaktif (tab, tombol skor, filter kategori, tautan kontak) wajib memiliki area sentuh minimal `44px × 44px`.

---

## 6. Motion & Interaction

- **Fisika & Kurva Gerak:** Transisi CSS memakai kurva berbobot `cubic-bezier(0.22, 1, 0.36, 1)` dengan durasi `180ms` (interaksi mikro) hingga `300ms` (masuk layar). Animasi Motion/JS memakai spring (`stiffness: 100, damping: 20`). Dilarang memakai easing linear untuk interaksi tombol/kartu.
- **Animasi Berbasis Gulir (CSS Compositor-Only):** Pertahankan pola `css/home-scroll-fx.css` (`@supports (animation-timeline: view())`) yang hanya menganimasikan `opacity`, `translate`, dan `scale` pada elemen anak.
- **Hanya Gerak Bermakna:** Hapus seluruh animasi `infinite` dekoratif (`momentsRainbowShift`, `accGoldPulse`, bola ambient berputar). Sisakan animasi berulang hanya pada titik indikator pertandingan yang benar-benar berstatus `LIVE` dan marquee sponsor yang otomatis dijeda saat di luar layar (`.is-offscreen`).
- **Aksesibilitas & Hemat Data:** Hormati `@media (prefers-reduced-motion: reduce)` dan `navigator.connection.saveData` — seluruh animasi dan pustaka motion nonaktif seketika dengan konten tetap pada `opacity: 1`.

---

## 7. Anti-Patterns (Dilarang Keras)

Aturan wajib untuk setiap perubahan UI ke depan pada repositori ini:

1. **Dilarang memakai emoji di UI** (ganti seluruh 510 emoji secara bertahap dengan ikon SVG monokrom dari sprite).
2. **Dilarang memakai font `Inter`** maupun font serif generik (`Times New Roman`, `Georgia`, `Garamond`, `Palatino`).
3. **Dilarang memakai hitam murni (`#000000`)** — selalu gunakan `#0B0E14` atau `#121620`.
4. **Dilarang memakai cahaya neon / pendar warna (`box-shadow` berwarna)**, bola blur latar (`.ambient-orb`), dan gradien ungu/biru elektrik.
5. **Dilarang memakai teks bergradien (`background-clip: text`)** pada judul besar.
6. **Dilarang membuat Hero rata tengah simetris di desktop** dan **dilarang membuat baris 3 kartu seragam identik** untuk statistik/fitur.
7. **Dilarang memakai teks pengisi UI** ("Scroll to explore", "Swipe down", panah gulir memantul).
8. **Dilarang membuat angka/statistik fiktif** (gunakan hanya angka nyata turnamen atau placeholder `[belum tersedia]` / `Belum ditentukan`).
9. **Dilarang memakai format label AI klise** seperti `LIVE // 2026`, `STATS // ACC`, atau copywriting klise ("Elevate", "Seamless", "Unleash", "Next-Gen").
10. **Dilarang memakai kursor mouse kustom** dan **dilarang menumpuk `!important` baru** untuk menutupi konflik cascade — selesaikan langsung di token atau hapus aturan lama yang bertabrakan.

---

## 8. Peta Migrasi Bertahap (Tanpa Mengubah Logika Supabase)

Agar transisi dari tampilan lama ke sistem desain ini aman dan terukur:

1. **Fase 1 — Fondasi Token & Tipografi:** Muat `JetBrains Mono` di `index.html`, perbarui variabel warna di `:root` ke palet *Night Arena Editorial* (1 aksen `#D99B26`, latar `#0B0E14` / `#121620` / `#181D2A`), hapus `.ambient-mesh-bg` dan animasi `momentsRainbowShift` / `accGoldPulse`.
2. **Fase 2 — Rombak Beranda Anti-Slop:** Ubah `#homeHeroFullscreen` menjadi split asimetris rata kiri di desktop, rombak `#homeStatsShowcase` dari 3 kotak kaca menjadi pita papan skor editorial ber-hairline, dan terapkan skala `--space-section` seragam.
3. **Fase 3 — Bersihkan Kartu, Tabel & Bagan:** Hapus 78 glow `box-shadow` warna dan `backdrop-filter` berlebih pada kartu laga, klasemen, dan bagan; ganti emoji UI utama dengan sprite ikon SVG monokrom.
4. **Fase 4 — Verifikasi:** Jalankan `npm run build`, `npm run verify:fx`, dan `npm test` untuk memastikan nol regresi layout, kontras WCAG AA, dan nol horizontal scroll di `320px`–`1280px`.
