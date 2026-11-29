# 🏆 ACC Futsal 2026 — Al-Fayyadh Champions Cup

**Portal Resmi Turnamen Futsal Antar-Sekolah & Pesantren**  
Diselenggarakan oleh **Ma'had Tahfizhul Qur'an Al Fayyadh** · **22 – 29 November 2026** · **GOR Futsal Ma'had Al-Fayyadh (Maros, Sulawesi Selatan)**  
Website Live: **[https://accfutsal2026.vercel.app](https://accfutsal2026.vercel.app)**

---

## 📖 Pengenalan Website

**ACC Futsal 2026** adalah portal informasi dan manajemen turnamen digital resmi untuk ajang **Al-Fayyadh Champions Cup (ACC) 2026** yang mempertandingkan **32 tim** dalam dua kategori (**16 Tim SMP/MTs** dan **16 Tim SD/MI**).

Website ini menggantikan papan informasi manual dengan satu pusat data terpadu yang dapat diakses langsung oleh pemain, pelatih, ofisial, orang tua, suporter, dan sponsor dari HP maupun laptop tanpa perlu menginstal aplikasi tambahan.

### Fitur Utama di Dalam Website
- **🏠 Beranda Portal & Sorotan Turnamen**: Menampilkan identitas turnamen, siaran/embed live streaming (jika aktif), **ACC Moments**, **Bintang Lapangan (MVP Carousel)**, berita turnamen, dan showcase **Official Sponsors**.
- **📅 Jadwal & Live Score Real-Time**: Daftar jadwal pertandingan harian (Fase Grup hingga Grand Final), status *Live / Selesai / Akan Datang*, serta halaman **Detail Laga** berisi pencetak gol, kartu, lineup, foul, dan rekap adu penalti.
- **📊 Klasemen Grup Otomatis**: Perhitungan poin, jumlah main, menang/seri/kalah, selisih gol, hingga tiebreaker peringkat otomatis untuk Grup A–D pada kategori SMP dan SD.
- **🎲 Draw Grup & 🏆 Bagan Fase Gugur**: Tampilan pembagian grup dan bagan *knockout* interaktif mulai dari Perempat Final, Semifinal, Perebutan Juara 3, hingga Grand Final.
- **🛡️ Daftar Tim & Profil Skuad**: Informasi lengkap 32 tim peserta beserta logo, pelatih, asisten pelatih, ofisial medis, daftar pemain, nomor punggung, dan statistik masing-masing.
- **🥇 Statistik Top Skor & Disiplin Kartu**: Peringkat pencetak gol terbanyak (*Golden Boot*) dan rekapitulasi kartu kuning/merah seluruh pemain.
- **📜 Regulasi & Juknis Resmi**: Petunjuk teknis pertandingan lengkap beserta akses dokumen Juknis resmi turnamen.

---

## 🚀 Keunggulan Website (Untuk Sekolah, Suporter & Mitra)

1. **Pembaruan Skor Langsung (*Real-Time Sync*)**  
   Begitu panitia memperbarui skor, pencetak gol, atau kartu dari meja pertandingan, perubahan langsung tersinkron ke perangkat penonton di tribun maupun di rumah.
2. **Cepat & Hemat Kuota di Jaringan Seluler Lapangan**  
   - Kode panel admin dimuat terpisah (*lazy-load*) sehingga penonton hanya mengunduh aset publik.  
   - Seluruh CSS & JS dikecilkan otomatis saat build (*minified*), dan aset visual tim dikelola melalui Storage berformat WebP HD berkecepatan tinggi.
3. **Transparan, Rapi, & Anti-Salah Hitung**  
   Klasemen grup, top skor, rekap kartu, dan kelolosan babak gugur dihitung secara terstruktur dari data pertandingan resmi yang sama.
4. **Keamanan Data Terjaga**  
   - Pengunjung publik hanya memiliki akses baca (*read-only*).  
   - Seluruh perubahan data di database dilindungi autentikasi **Supabase Auth** dan daftar izin admin resmi (**Row Level Security / RLS** di PostgreSQL) serta header keamanan HTTP (`CSP`, `X-Frame-Options`, `nosniff`, SRI).
5. **Siap Promosi Sponsor & Publikasi Media**  
   Menyediakan area khusus *Sponsor Utama* serta *Mitra & Sponsor Pendukung*, spotlight *MVP*, galeri *ACC Moments*, dan tombol salin rekap hasil pertandingan harian siap kirim ke grup WhatsApp.

---

## 📱 Panduan Penggunaan

### A. Untuk Penonton, Peserta, Pelatih & Orang Tua

1. **Buka Website Resmi**: Akses [https://accfutsal2026.vercel.app](https://accfutsal2026.vercel.app) lewat browser HP atau laptop.
2. **Pilih Kategori Turnamen (`SMP` / `SD`)**: Gunakan tombol pemilih kategori mengambang di pojok layar untuk berpindah antara data kategori **SMP/MTs** dan **SD/MI**.
3. **Navigasi Menu Utama**:
   - **Beranda**: Ringkasan acara, sorotan momen terbaik, MVP pilihan, dan daftar sponsor.
   - **Jadwal**: Lihat jam main, lapangan, dan skor terbaru. Klik salah satu kartu laga untuk membuka **Detail Pertandingan** (pencetak gol, kartu, lineup, dan skor penalti).
   - **Klasemen**: Cek posisi tim Anda di Grup A, B, C, atau D. Klik nama tim untuk melihat profil skuadnya.
   - **Draw Grup & Bagan**: Pantau peta persaingan fase grup sampai jalur menuju Grand Final.
   - **Tim & Statistik**: Lihat daftar pemain tiap sekolah dan klasemen pencetak gol terbanyak serta catatan kartu disiplin.
   - **Regulasi**: Baca aturan resmi pertandingan, ketentuan pakaian, sanksi kartu, dan tata tertib suporter.
4. **Cek Status Koneksi Cloud**: Titik indikator di header menunjukkan status sambungan ke server data (*hijau = terhubung real-time*).

---

### B. Untuk Panitia & Operator Pertandingan

> [!NOTE]
> Tombol panel panitia disembunyikan secara default agar tampilan pengunjung tetap bersih. Akses tulis hanya aktif untuk akun panitia resmi yang terdaftar di `auth.users` dan `public.admin_users` Supabase.

#### 1. Masuk ke Mode Panitia
Gunakan salah satu dari dua jalur berikut:
- Buka URL khusus **`?panitia`** atau **`#panitia`** (misalnya `https://accfutsal2026.vercel.app/?panitia`), **atau**
- **Ketuk/klik Logo ACC** di header kiri atas sebanyak **3 kali berturut-turut** dalam 3,5 detik.
- Masukkan **Email** dan **Password** akun panitia resmi, lalu klik **Masuk Mode Panitia**.

#### 2. Input Skor & Jalannya Laga (*Quick Score*)
1. Buka tab **Jadwal** (atau **Bagan**), lalu klik tombol **✏️ Skor** pada pertandingan yang berlangsung.
2. Atur skor Home/Away dengan tombol `+` / `-`, isi menit pertandingan, status laga (`Live` / `Selesai`), serta catat **pencetak gol**, **kartu kuning/merah**, **foul**, dan **skor/eksekutor adu penalti** (untuk babak gugur).
3. Klik simpan — skor otomatis tersinkron ke Cloud Supabase, klasemen grup, top skor, dan bagan gugur.

#### 3. Mengatur Jadwal & Tim Lawan (*Drawing Manual*)
- Klik **Panel Panitia** (ikon ⚙️ di header setelah login) → **Atur Tim Lawan & Jadwal (Drawing Manual)**, atau klik tombol **+ Tambah Laga** di tab **Jadwal**.
- Anda dapat menentukan tanggal, jam, grup/babak knockout, dan pasangan tim secara langsung.

#### 4. Mengelola Data Tim, Skuad & Upload Massal
- **Edit Tim Satuan**: Buka tab **Tim** → klik **Edit Tim / Skuad** untuk mengubah nama, warna, ofisial (pelatih, asisten pelatih, medis), logo tim, dan daftar pemain beserta fotonya.
- **Upload Massal (*Batch Upload*)**: Dari Panel Panitia / Modal Tim, unggah folder tim, file `.xlsx` / `.docx`, atau arsip `.zip` berisi data pemain dan foto untuk diproses otomatis.

#### 5. Mengelola Konten Beranda, Rekap WA & Pemeliharaan Media
Di dalam **⚙️ Panel Kontrol Panitia**, operator dapat:
- Memperbarui **Nama Turnamen, Venue, Tanggal, & Running Announcement**.
- Mengelola **⭐ MVP Carousel**, **⚡ ACC Moments**, **🤝 Sponsor**, **📷 Hero Banner**, dan **📸 Pusat Upload Foto & Media**.
- Mengklik **`📋 Salin Rekap Laga (Format WA)`** untuk langsung menyalin hasil pertandingan ke WhatsApp.
- Mengklik **`☁️ Optimasi & Migrasi Foto ke Storage`** apabila masih ada foto base64 atau file besar lama agar otomatis dikonversi ke **WebP HD** di bucket `tournament-assets`.
- Mengunduh atau memulihkan cadangan data turnamen lewat **Download / Restore JSON**.

---

## 🛠️ Ringkasan Teknis & Pengelolaan Deploy (Developer)

| Komponen | Teknologi / Lokasi |
| :--- | :--- |
| **Frontend** | Vanilla HTML, CSS, & JavaScript ([index.html](index.html), `css/`, `js/`) |
| **Build & Minifikasi** | `esbuild` via [build.mjs](build.mjs) → output produksi di `dist/` |
| **Hosting & Header Keamanan** | Vercel ([vercel.json](vercel.json), [.vercelignore](.vercelignore)) |
| **Database, Auth & Storage** | Supabase PostgreSQL + Auth + Realtime + Storage (`tournament-assets`) |
| **Skema & Migrasi SQL** | [supabase-schema.sql](supabase-schema.sql) & `supabase/migrations/` |

### Perintah Lokal
```bash
# Install dev dependency (esbuild)
npm install

# Bangun bundle ter-minifikasi ke folder dist/
npm run build
```

### Checklist Setup Database Supabase
1. Jalankan skema dasar [supabase-schema.sql](supabase-schema.sql) (atau migrasi pada `supabase/migrations/`) melalui **Supabase Dashboard → SQL Editor**.
2. Matikan pendaftaran publik (*Allow new users to sign up*) di **Authentication Settings**, buat akun admin di **Authentication → Users**, lalu daftarkan email admin resmi ke tabel allowlist:
   ```sql
   INSERT INTO public.admin_users (email)
   VALUES ('email-panitia@domain.com')
   ON CONFLICT (email) DO NOTHING;
   ```
3. Pastikan bucket `tournament-assets` berstatus `PUBLIC`, memiliki 3 policy admin (`INSERT`, `UPDATE`, `DELETE` — tanpa policy `SELECT` publik), batas ukuran **5 MB**, dan **Allowed MIME types**: `image/jpeg, image/png, image/webp`.
4. Jalankan query pengecekan di [supabase/verify_rls.sql](supabase/verify_rls.sql) untuk memverifikasi RLS, kolom sensitif, RPC lama, dan izin `public.is_admin()`.
