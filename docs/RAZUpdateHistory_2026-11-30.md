# RAZBerry Browser - Update History (2026-11-30)

**Tanggal**: 2026-11-30  
**Versi**: 1.2.0  
**Author**: RAZ Creative Studio  

---

## Ringkasan Pembaruan (Untuk Pengguna Umum)

Hari ini **RAZBerry Browser** resmi punya fitur bawaan baru bernama **RAZBerry SingleFile** (terinspirasi dari *gildas-lormeau/SingleFile*).

Dengan fitur ini, kamu bisa menyimpan halaman web apa pun—lengkap dengan tampilan, warna, gambar, font, dan isi frame-nya—menjadi **1 file `.html` saja** yang bisa dibuka kapan saja tanpa internet. Tidak perlu install ekstensi tambahan!

### Cara Pakainya di RAZBerry:
1. Klik ikon **SingleFile** di sisi kanan **URL Bar**, atau klik kanan di halaman lalu pilih **Simpan Halaman sebagai SingleFile**, atau tekan **`Ctrl + Shift + Y`**.
2. Di jendela pop-up RAZBerry SingleFile, kamu bisa memilih:
   - **Simpan Halaman Penuh** atau **Teks Terpilih Saja** (jika kamu memblok teks tertentu).
   - **Hapus Script JS** (disarankan aktif agar halaman aman dan tampilannya tidak berantakan saat dibuka offline).
   - **Sematkan Gambar, CSS & Font**, **Nested Iframe**, dan **Muat Gambar Lazy-Load Otomatis**.
   - **Quick Save** langsung ke folder *Downloads*, atau pilih lokasi penyimpanan sendiri.
3. Mau rapikan halaman dulu sebelum disimpan? Klik **Anotasi Halaman** untuk menyorot teks (*Highlight*), menghapus iklan/elemen pengganggu, atau menempelkan catatan langsung di halaman!

---

## Detail Teknis & Arsitektur

1. **JSWindowActor Parent & Child (`razberry/src/zen/singlefile/`)**
   - `RAZSingleFileParent.sys.mjs`: Menangani pengambilan resource eksternal (`http:`/`https:`) dari chrome process (bebas CORS, dilengkapi cache memori per job & timeout 12 detik), menulis file UTF-8 via `IOUtils`, serta membuka/menampilkan hasil file di File Explorer.
   - `RAZSingleFileChild.sys.mjs`: Melakukan cloning DOM non-destruktif, sinkronisasi state form (`input`, `textarea`, `select`), konversi `<canvas>` ke PNG Data URL, auto-scroll lazy-load images, resolusi rekursif `@import` dan `url(...)` pada CSS, penyematan gambar/font ke Base64, serialisasi `<iframe>` ke `srcdoc`, sanitasi `<script>`/`on*`, serta mode Anotasi Interaktif via Shadow DOM.

2. **Chrome UI & Custom Modal**
   - `RAZSingleFile.mjs` & `RAZSingleFile.css`: Menyediakan Page Action button (`#raz-singlefile-page-action`), 3 menu konteks di `#contentAreaContextMenu`, shortcut `Ctrl + Shift + Y`, serta Custom Modal bertema solid Black-Pink Raspberry (`#120305`, `#C72C48`, `#FF4081`) lengkap dengan progress bar real-time dan tombol aksi pasca-simpan.

3. **Integrasi Build & Packaging**
   - `RAZAddSingleFile.py`: Mengamankan backup `backup/omni.ja.pre-singlefile`, menyuntikkan 4 file modul/UI ke `dist/RAZBerry/browser/omni.ja`, mendaftarkan actor `RAZSingleFile` di `modules/ZenActorsManager.sys.mjs`, memuat `RAZSingleFile.mjs` di `chrome/browser/content/browser/ZenPreloadedScripts.js`, dan menyisipkan elemen UI + CSS di `chrome/browser/content/browser/browser.xhtml`.
   - `RAZBuildBrowser.ps1`: Diperbarui ke 12 tahap build dengan memanggil `RAZAddSingleFile.py` di langkah terakhir.

---

## Verifikasi yang Dijalankan
- `python RAZAddSingleFile.py`: Sukses menyuntikkan seluruh file dan mem-patch `ZenActorsManager.sys.mjs`, `ZenPreloadedScripts.js`, dan `browser.xhtml` tanpa error.
- `node --check` pada `RAZSingleFileParent.sys.mjs`, `RAZSingleFileChild.sys.mjs`, dan `RAZSingleFile.mjs`: Lolos tanpa syntax error.
- Verifikasi isi `dist/RAZBerry/browser/omni.ja`: Seluruh 4 file baru dan 3 patch terkonfirmasi ada di dalam arsip.

---

## Pemasangan RAZ Download Manager Extension (`v1.0.1`)

- **Bundling XPI**: Ekstensi resmi `RAZDownloadManager-1.0.1-extension-firefox.xpi` (`integration@razdownloadmanager.com`) dari `razcreativestudio/razdownloadmanager` telah dipasang ke `dist/RAZBerry/distribution/extensions/integration@razdownloadmanager.com.xpi` dan diarsipkan di `razberry/configs/extensions/`.
- **Enterprise Policy & Prefs**: `dist/RAZBerry/distribution/policies.json` diperbarui dengan `ExtensionSettings` (`installation_mode: "normal_installed"`, `default_area: "navbar"`), dan `razberry-prefs.js` menambahkan `xpinstall.signatures.required = false`.
- **Otomatisasi Build**: `RAZInstallDownloadManager.py` dibuat dan diintegrasikan ke `RAZBuildBrowser.ps1` (langkah `[13/13]`).
- **Rekomendasi Pendamping**: Pengguna sangat disarankan menginstal aplikasi desktop **RAZ Download Manager** (`RAZDownloadManager-1.0.1-setup.exe`) agar fitur *native messaging*, akselerasi download, dan penangkap video dari ekstensi ini aktif sepenuhnya.
