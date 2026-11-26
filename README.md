# ORCHID MONITOR — versi pengembangan

Website pemantauan suhu dan kelembapan udara pada bibit anggrek hasil bioteknologi kultur jaringan berbasis ESP32, DHT22, Blynk, dan Netlify.

## Struktur
- `index.html` — struktur halaman dan navigasi.
- `style.css` — tampilan responsif desktop dan ponsel.
- `app.js` — pemantauan, grafik, KPI, profil, riwayat lokal, DIKW, rekomendasi, dan data validasi.
- `netlify/functions/sensor.mjs` — mengambil nilai Blynk V0 (suhu) dan V1 (kelembapan) menggunakan token sisi server.

## Environment variable Netlify
Tetapkan `BLYNK_AUTH_TOKEN` pada pengaturan environment variable situs Netlify. Jangan menaruh token pada file frontend atau repository.

## Deploy
Upload/commit isi folder ini ke repository GitHub yang terhubung ke Netlify. Pastikan publish directory adalah root repository dan Netlify Functions directory adalah `netlify/functions` (pengaturan default Netlify biasanya mendeteksinya; jika perlu, tambahkan konfigurasi sesuai pengaturan situs).

## Catatan penting
1. Rentang awal suhu 20–28 °C dan RH 50–80% hanya nilai sementara untuk demonstrasi. Ubah pada halaman Dashboard KPI berdasarkan literatur/protokol penelitian yang benar-benar digunakan.
2. Riwayat, profil penelitian, dan ambang pada versi ini disimpan di `localStorage` browser. Data tersebut menetap pada browser/perangkat yang sama, tetapi tidak otomatis dibagikan ke semua pengunjung. Penyimpanan historis terpusat untuk semua pengunjung memerlukan database/backend tambahan.
3. Dataset validasi 10 pengukuran HTC-2 dan DHT22 dimasukkan sebagai data yang dicatat pada 26 November 2026 pukul 14.16–14.25. HTC-2 IN dan OUT ditampilkan terpisah karena posisi sensor belum dikonfirmasi.
4. Status lingkungan adalah perbandingan terhadap ambang yang dikonfigurasi, bukan diagnosis tanaman atau bukti kondisi optimal.
5. DHT22 mengukur kondisi udara di sekitar sensor, bukan otomatis kondisi di dalam botol kultur atau media.


## Tim pengembang
- Alisha Fuadi — 4442240010
- Tiara Like Andrea — 4442240027
- Lidya Megalonia Sihombing — 4442240077
- Nila Nismalia — 4442240259

Identitas tim ditampilkan pada halaman Tentang Sistem.
