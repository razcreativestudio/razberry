# RAZBerry Browser - Update History (2026-12-01)

**Tanggal**: 2026-12-01  
**Versi**: 1.2.1 (`v1.19.8b-raz4`)  
**Author**: RAZ Creative Studio  

---

## Ringkasan Pembaruan
- **Submenu Klik Kanan `SingleFile >`**: Dirancang ulang mengikuti layout standar SingleFile tanpa kotak ikon kosong (`Save page with SingleFile`, `Save page & assets as ZIP (.zip)`, `Annotate and save the page...`, `Save selection`, `Save selected/unpinned/all tabs`, `Auto-save >`, `Batch save URLs...`, `View pending saves...`).
- **Perbaikan Engine & UI**:
  - Menambahkan `import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs"` di `RAZSingleFileParent.sys.mjs` agar proses fetch aset berjalan mulus.
  - Perbaikan tombol **Buka** dan **Folder** pada panel *Pending & Completed Saves* agar langsung mengeksekusi `nsIFile` di Chrome process (`.html` dibuka di tab baru RAZBerry, `.zip` dibuka di Windows, **Folder** membuka Windows Explorer).
- **Rilis Website & GitHub `v1.19.8b-raz4`**:
  - Pembaruan halaman `/download/` di `razberry-www` ke `v1.19.8b-raz4` beserta rekomendasi instalasi **RAZ Download Manager**.
  - Kompilasi ulang `RAZBerrySetup.exe`, `razberry.installer.exe`, dan `Uninstall-RAZBerry.exe` serta publikasi ke GitHub Releases dan hosting IDwebhost (`razberry.it-raz.com`).
