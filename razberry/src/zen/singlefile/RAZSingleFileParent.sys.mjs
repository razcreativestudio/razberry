/**
 * ==============================================================================
 * Metadata & Header File
 * Proyek        : RAZBerry Browser
 * File          : RAZSingleFileParent.sys.mjs
 * Dibuat Pada   : 2026-11-30
 * Author        : RAZ Creative Studio
 * Deskripsi     : JSWindowActorParent untuk fitur RAZBerry SingleFile.
 *                 Menangani pengambilan resource lintas-origin (CSS, gambar, font)
 *                 tanpa hambatan CORS, penyimpanan file HTML mandiri ke disk,
 *                 serta komunikasi progres antara content process dan chrome UI.
 * ==============================================================================
 */

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
});

// Cache resource sementara di memori per job agar URL yang sama tidak di-fetch berulang kali
const gResourceCache = new Map();
const MAX_CACHE_ENTRIES = 600;
const FETCH_TIMEOUT_MS = 12000;
const MAX_RESOURCE_BYTES = 25 * 1024 * 1024; // Batas aman 25 MB per aset

/**
 * Mengubah ArrayBuffer menjadi string Base64 secara bertahap (chunked)
 * agar tidak memicu stack overflow pada file gambar/font berukuran besar.
 */
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000; // 32 KB per chunk
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

/**
 * Membersihkan nama file dari karakter ilegal sistem file Windows/POSIX.
 */
function sanitizeFileName(name) {
  const cleaned = (name || "razberry-page")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
  return cleaned || "razberry-page";
}

/**
 * Memastikan path file unik jika file dengan nama sama sudah ada di folder Downloads.
 */
async function getUniqueFilePath(dirPath, baseName, ext = ".html") {
  let candidate = PathUtils.join(dirPath, `${baseName}${ext}`);
  let counter = 1;
  while (await IOUtils.exists(candidate)) {
    candidate = PathUtils.join(dirPath, `${baseName} (${counter})${ext}`);
    counter += 1;
  }
  return candidate;
}

export class RAZSingleFileParent extends JSWindowActorParent {
  async receiveMessage(message) {
    switch (message.name) {
      case "RAZSingleFile:FetchResource":
        return this.#handleFetchResource(message.data);

      case "RAZSingleFile:ClearCache":
        gResourceCache.clear();
        return { ok: true };

      case "RAZSingleFile:Progress": {
        const win = this.browsingContext?.topChromeWindow;
        if (win?.gRAZSingleFile) {
          win.gRAZSingleFile.onProgress(message.data);
        }
        return true;
      }

      case "RAZSingleFile:AnnotationAction": {
        const win = this.browsingContext?.topChromeWindow;
        if (win?.gRAZSingleFile) {
          win.gRAZSingleFile.onAnnotationAction(message.data);
        }
        return true;
      }

      case "RAZSingleFile:SaveToFile":
        return this.#handleSaveToFile(message.data);

      case "RAZSingleFile:OpenFile":
        return this.#handleFileShellAction(message.data?.filePath, "launch");

      case "RAZSingleFile:RevealFile":
        return this.#handleFileShellAction(message.data?.filePath, "reveal");

      default:
        return null;
    }
  }

  /**
   * Mengambil resource eksternal (CSS, image, font) dengan hak akses sistem
   * untuk melewati batasan CORS halaman web.
   */
  async #handleFetchResource({ url }) {
    if (!url || typeof url !== "string") {
      return { ok: false, error: "URL tidak valid" };
    }

    // Hanya proses URL HTTP/HTTPS di parent process
    if (!/^https?:\/\//i.test(url)) {
      return { ok: false, error: "Protokol tidak didukung di parent fetcher" };
    }

    if (gResourceCache.has(url)) {
      return gResourceCache.get(url);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        credentials: "include",
        cache: "force-cache",
        signal: controller.signal,
      });

      if (!response.ok) {
        return { ok: false, error: `HTTP ${response.status}` };
      }

      const contentType =
        response.headers.get("content-type")?.split(";")[0]?.trim() ||
        "application/octet-stream";

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > MAX_RESOURCE_BYTES) {
        return { ok: false, error: "Ukuran aset melebihi batas 25MB" };
      }

      const base64 = arrayBufferToBase64(buffer);
      const result = {
        ok: true,
        contentType,
        base64,
        finalUrl: response.url || url,
        byteLength: buffer.byteLength,
      };

      // Kelola ukuran cache agar RAM tetap hemat
      if (gResourceCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = gResourceCache.keys().next().value;
        gResourceCache.delete(oldestKey);
      }
      gResourceCache.set(url, result);
      return result;
    } catch (err) {
      return { ok: false, error: err?.message || "Fetch gagal" };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Menyimpan string HTML mandiri ke disk menggunakan Quick Save (Downloads)
   * atau dialog Save As (nsIFilePicker).
   */
  async #handleSaveToFile({ html, suggestedName, quickSave }) {
    try {
      const win = this.browsingContext?.topChromeWindow;
      const cleanName = sanitizeFileName(suggestedName);
      let targetPath = null;

      if (quickSave) {
        const downloadsDir = await lazy.Downloads.getPreferredDownloadsDirectory();
        targetPath = await getUniqueFilePath(downloadsDir, cleanName, ".html");
      } else {
        if (!win) {
          return { ok: false, error: "Chrome window tidak tersedia" };
        }
        const picker = Cc["@mozilla.org/filepicker;1"].createInstance(
          Ci.nsIFilePicker
        );
        picker.init(
          win.browsingContext,
          "Simpan Halaman sebagai SingleFile (RAZBerry)",
          Ci.nsIFilePicker.modeSave
        );
        picker.defaultString = `${cleanName}.html`;
        picker.defaultExtension = "html";
        picker.appendFilter("SingleFile HTML (*.html)", "*.html");
        picker.appendFilters(Ci.nsIFilePicker.filterAll);

        const pickerResult = await new Promise(resolve => {
          picker.open(res => resolve(res));
        });

        if (
          pickerResult !== Ci.nsIFilePicker.returnOK &&
          pickerResult !== Ci.nsIFilePicker.returnReplace
        ) {
          return { ok: false, canceled: true };
        }
        targetPath = picker.file.path;
      }

      // Tulis file HTML UTF-8 secara langsung dan aman menggunakan IOUtils
      await IOUtils.writeUTF8(targetPath, html);
      const fileInfo = await IOUtils.stat(targetPath);

      return {
        ok: true,
        filePath: targetPath,
        fileName: PathUtils.filename(targetPath),
        byteLength: fileInfo?.size ?? html.length,
      };
    } catch (err) {
      return { ok: false, error: err?.message || "Gagal menulis file HTML" };
    }
  }

  /**
   * Membuka file hasil simpanan atau menampilkan lokasinya di File Explorer.
   */
  #handleFileShellAction(filePath, action) {
    try {
      if (!filePath) return { ok: false };
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(filePath);
      if (!file.exists()) {
        return { ok: false, error: "File tidak ditemukan" };
      }
      if (action === "reveal") {
        file.reveal();
      } else {
        file.launch();
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || "Gagal membuka file" };
    }
  }
}
