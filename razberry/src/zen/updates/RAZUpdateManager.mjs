/**
 * ==============================================================================
 * Metadata & Header File
 * Proyek        : RAZBerry Browser
 * File          : RAZUpdateManager.mjs
 * Dibuat Pada   : 2026-12-01
 * Author        : RAZ Creative Studio
 * Deskripsi     : Sistem pengecekan & instalasi update RAZBerry Browser langsung
 *                 dari GitHub Update Server (updates/windows-x64.json & GitHub
 *                 Releases API), terinspirasi dari zen-browser/updates-server.
 * ==============================================================================
 */

const CURRENT_DEFAULT_TAG = "v1.19.8b-raz4";
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // Cek otomatis setiap 6 jam

const UPDATE_ENDPOINTS = [
  "https://raw.githubusercontent.com/razcreativestudio/razberry/main/updates/windows-x64.json",
  "https://razberry.it-raz.com/updates/windows-x64.json",
  "https://api.github.com/repos/razcreativestudio/razberry/releases/latest",
];

function parseRazVersion(tag) {
  const clean = String(tag || "").trim().replace(/^v/i, "");
  const m = /^(\d+)\.(\d+)\.(\d+)([a-z]*)(?:-raz(\d+))?/i.exec(clean);
  if (!m) return { major: 0, minor: 0, patch: 0, raz: 0 };
  return {
    major: Number(m[1]) || 0,
    minor: Number(m[2]) || 0,
    patch: Number(m[3]) || 0,
    raz: Number(m[5]) || 0,
  };
}

function isNewerVersion(remoteTag, currentTag) {
  const a = parseRazVersion(remoteTag);
  const b = parseRazVersion(currentTag);
  for (const key of ["major", "minor", "patch", "raz"]) {
    if (a[key] > b[key]) return true;
    if (a[key] < b[key]) return false;
  }
  return false;
}

function formatMB(bytes) {
  if (!bytes) return "-";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

class RAZUpdateController {
  #initialized = false;
  #overlay = null;
  #latestInfo = null;
  #isDownloading = false;

  init() {
    if (this.#initialized) return;
    this.#initialized = true;

    const helpItem = document.getElementById("raz-check-updates");
    if (helpItem) {
      helpItem.addEventListener("command", () => this.checkNow({ manual: true }));
    }

    // Jadwalkan pengecekan otomatis 8 detik setelah browser terbuka
    setTimeout(() => this.#autoCheckIfDue(), 8000);
  }

  get #currentTag() {
    try {
      return Services.prefs.getStringPref("razberry.update.current-tag", CURRENT_DEFAULT_TAG);
    } catch {
      return CURRENT_DEFAULT_TAG;
    }
  }

  async #autoCheckIfDue() {
    try {
      if (!Services.prefs.getBoolPref("razberry.update.enabled", true)) return;
      const lastCheck = Number(
        Services.prefs.getStringPref("razberry.update.last-check", "0")
      );
      if (Date.now() - lastCheck < CHECK_INTERVAL_MS) return;
      await this.checkNow({ manual: false });
    } catch {
      // Abaikan error network di background check
    }
  }

  async #fetchLatestManifest() {
    for (const url of UPDATE_ENDPOINTS) {
      try {
        const resp = await fetch(url, { cache: "no-store" });
        if (!resp.ok) continue;
        const data = await resp.json();

        // Format 1: Static update manifest (updates/windows-x64.json)
        if (data?.tag && data?.downloadUrl) {
          return {
            tag: data.tag,
            version: data.version || data.tag,
            downloadUrl: data.downloadUrl,
            sha256: data.sha256 || "",
            sizeBytes: data.sizeBytes || 0,
            notesUrl: data.notesUrl || "https://github.com/razcreativestudio/razberry/releases/latest",
            notes: data.notes || "",
          };
        }

        // Format 2: GitHub Releases API fallback
        if (data?.tag_name && Array.isArray(data?.assets)) {
          const setupAsset = data.assets.find(
            a => a.name === "RAZBerrySetup.exe"
          );
          if (setupAsset) {
            return {
              tag: data.tag_name,
              version: data.tag_name.replace(/^v/i, ""),
              downloadUrl: setupAsset.browser_download_url,
              sha256: "",
              sizeBytes: setupAsset.size || 0,
              notesUrl: data.html_url,
              notes: data.body || data.name || "",
            };
          }
        }
      } catch {
        // Coba endpoint berikutnya
      }
    }
    return null;
  }

  #ensureModal() {
    if (this.#overlay) return this.#overlay;

    const overlay = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    overlay.id = "raz-update-modal-overlay";
    overlay.setAttribute("hidden", "true");
    overlay.innerHTML = `
      <div class="raz-upd-modal" role="dialog" aria-modal="true">
        <div class="raz-upd-header">
          <div class="raz-upd-title-wrap">
            <span class="raz-upd-badge">Update Server</span>
            <span class="raz-upd-title">RAZBerry Update</span>
          </div>
          <button id="raz-upd-close" class="raz-upd-close" title="Tutup">×</button>
        </div>
        <div class="raz-upd-body">
          <div class="raz-upd-card">
            <div class="raz-upd-ver-row">
              <span>Versi Terpasang:</span>
              <strong id="raz-upd-cur-ver">-</strong>
            </div>
            <div class="raz-upd-ver-row">
              <span>Versi Terbaru (GitHub):</span>
              <strong id="raz-upd-new-ver">Memeriksa...</strong>
            </div>
          </div>
          <div id="raz-upd-status" class="raz-upd-card">Memeriksa pembaruan dari GitHub Update Server...</div>
          <div id="raz-upd-progress-wrap" class="raz-upd-card" hidden="true">
            <div class="raz-upd-progress-track">
              <div id="raz-upd-progress-fill" class="raz-upd-progress-fill"></div>
            </div>
            <div id="raz-upd-progress-text" class="raz-upd-notes">Mengunduh RAZBerrySetup.exe...</div>
          </div>
        </div>
        <div class="raz-upd-footer">
          <button id="raz-upd-skip" class="raz-upd-btn" hidden="true">Lewati Versi Ini</button>
          <div class="raz-upd-btn-group">
            <button id="raz-upd-cancel" class="raz-upd-btn">Tutup</button>
            <button id="raz-upd-install" class="raz-upd-btn raz-upd-btn-primary" hidden="true">Download &amp; Install</button>
          </div>
        </div>
      </div>
    `;

    const mount = document.getElementById("browser") || document.documentElement;
    mount.appendChild(overlay);
    this.#overlay = overlay;

    const close = () => {
      if (!this.#isDownloading) overlay.setAttribute("hidden", "true");
    };
    overlay.addEventListener("click", e => {
      if (e.target === overlay) close();
    });
    overlay.querySelector("#raz-upd-close").addEventListener("click", close);
    overlay.querySelector("#raz-upd-cancel").addEventListener("click", close);

    overlay.querySelector("#raz-upd-skip").addEventListener("click", () => {
      if (this.#latestInfo?.tag) {
        Services.prefs.setStringPref("razberry.update.skipped-tag", this.#latestInfo.tag);
      }
      close();
    });

    overlay.querySelector("#raz-upd-install").addEventListener("click", () => {
      this.#downloadAndInstall();
    });

    return overlay;
  }

  async checkNow({ manual = false } = {}) {
    const current = this.#currentTag;
    const overlay = manual ? this.#ensureModal() : null;

    if (overlay) {
      overlay.querySelector("#raz-upd-cur-ver").textContent = current;
      overlay.querySelector("#raz-upd-new-ver").textContent = "Memeriksa...";
      overlay.querySelector("#raz-upd-status").textContent =
        "Menghubungi GitHub Update Server...";
      overlay.querySelector("#raz-upd-progress-wrap").hidden = true;
      overlay.querySelector("#raz-upd-install").hidden = true;
      overlay.querySelector("#raz-upd-skip").hidden = true;
      overlay.removeAttribute("hidden");
    }

    const latest = await this.#fetchLatestManifest();
    try {
      Services.prefs.setStringPref("razberry.update.last-check", String(Date.now()));
    } catch {
      // Abaikan
    }

    if (!latest) {
      if (overlay) {
        overlay.querySelector("#raz-upd-new-ver").textContent = "Gagal terhubung";
        overlay.querySelector("#raz-upd-status").textContent =
          "Tidak dapat menghubungi GitHub Update Server. Periksa koneksi internet kamu.";
      }
      return;
    }

    this.#latestInfo = latest;
    const hasUpdate = isNewerVersion(latest.tag, current);
    const skippedTag = Services.prefs.getStringPref("razberry.update.skipped-tag", "");

    if (!manual && (!hasUpdate || skippedTag === latest.tag)) {
      return;
    }

    const modal = this.#ensureModal();
    modal.querySelector("#raz-upd-cur-ver").textContent = current;
    modal.querySelector("#raz-upd-new-ver").textContent = latest.tag;

    if (hasUpdate) {
      modal.querySelector("#raz-upd-status").innerHTML = "";
      const notesEl = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      notesEl.className = "raz-upd-notes";
      notesEl.textContent =
        `Pembaruan ${latest.tag} (${formatMB(latest.sizeBytes)}) tersedia!\n\n${latest.notes}`;
      modal.querySelector("#raz-upd-status").appendChild(notesEl);
      modal.querySelector("#raz-upd-install").hidden = false;
      modal.querySelector("#raz-upd-skip").hidden = false;
      modal.removeAttribute("hidden");
    } else if (manual) {
      modal.querySelector("#raz-upd-status").textContent =
        "RAZBerry Browser kamu sudah menggunakan versi terbaru!";
      modal.removeAttribute("hidden");
    }
  }

  async #downloadAndInstall() {
    if (this.#isDownloading || !this.#latestInfo?.downloadUrl) return;
    this.#isDownloading = true;

    const modal = this.#ensureModal();
    const btnInstall = modal.querySelector("#raz-upd-install");
    const progWrap = modal.querySelector("#raz-upd-progress-wrap");
    const progFill = modal.querySelector("#raz-upd-progress-fill");
    const progText = modal.querySelector("#raz-upd-progress-text");

    btnInstall.disabled = true;
    progWrap.hidden = false;
    progFill.style.width = "0%";
    progText.textContent = "Menghubungi GitHub Releases...";

    try {
      const resp = await fetch(this.#latestInfo.downloadUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      const total = Number(resp.headers.get("content-length")) || this.#latestInfo.sizeBytes || 0;
      const reader = resp.body.getReader();
      const chunks = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        if (total > 0) {
          const pct = Math.min(100, Math.round((received / total) * 100));
          progFill.style.width = `${pct}%`;
          progText.textContent = `Mengunduh: ${formatMB(received)} / ${formatMB(total)} (${pct}%)`;
        } else {
          progText.textContent = `Mengunduh: ${formatMB(received)}...`;
        }
      }

      const merged = new Uint8Array(received);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }

      // Verifikasi SHA-256 jika tersedia di manifest
      if (this.#latestInfo.sha256 && crypto?.subtle) {
        progText.textContent = "Memverifikasi integritas SHA-256...";
        const hashBuf = await crypto.subtle.digest("SHA-256", merged);
        const hashHex = Array.from(new Uint8Array(hashBuf))
          .map(b => b.toString(16).padStart(2, "0"))
          .join("");
        if (hashHex.toLowerCase() !== this.#latestInfo.sha256.toLowerCase()) {
          throw new Error("Verifikasi SHA-256 gagal! File unduhan korup.");
        }
      }

      const tempDir = PathUtils.tempDir;
      const setupPath = PathUtils.join(tempDir, `RAZBerrySetup_${this.#latestInfo.tag}.exe`);
      await IOUtils.write(setupPath, merged);

      progFill.style.width = "100%";
      progText.textContent = "Unduhan selesai! Menjalankan installer...";

      const nsFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      nsFile.initWithPath(setupPath);
      nsFile.launch();
    } catch (err) {
      progText.textContent = `Gagal mengunduh update: ${err?.message || "Error tidak diketahui"}`;
    } finally {
      this.#isDownloading = false;
      btnInstall.disabled = false;
    }
  }
}

window.gRAZUpdateManager = new RAZUpdateController();

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", () => window.gRAZUpdateManager.init(), {
    once: true,
  });
} else {
  window.gRAZUpdateManager.init();
}
