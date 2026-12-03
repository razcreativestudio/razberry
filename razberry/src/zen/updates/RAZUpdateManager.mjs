/**
 * ==============================================================================
 * Metadata & Header File
 * Proyek        : RAZBerry Browser
 * File          : RAZUpdateManager.mjs
 * Dibuat Pada   : 2026-12-01
 * Diperbarui    : 2026-12-03 (Incremental Delta File Update + Major Update Fallback)
 * Author        : RAZ Creative Studio
 * Deskripsi     : Sistem pengecekan & instalasi update RAZBerry Browser langsung
 *                 dari GitHub Update Server (updates/windows-x64.json & GitHub
 *                 Releases API). Mendukung update inkremental (hanya unduh file
 *                 yang SHA-256-nya berubah) dan update besar (RAZBerrySetup.exe).
 * ==============================================================================
 */

const CURRENT_DEFAULT_TAG = "v1.19.8b-raz5";
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // Cek otomatis setiap 6 jam

const UPDATE_ENDPOINTS = [
  "https://raw.githubusercontent.com/razcreativestudio/razberry/main/updates/windows-x64.json",
  "https://razberry.it-raz.com/updates/windows-x64.json",
  "https://api.github.com/repos/razcreativestudio/razberry/releases/latest",
];

function parseRazVersion(tag) {
  const clean = String(tag || "").trim().replace(/^v/i, "");
  const m = /^(\d+)\.(\d+)\.(\d+)([a-z]*)(?:-raz(\d+))?/i.exec(clean);
  if (!m) return { major: 0, minor: 0, patch: 0, raz: 0, base: clean };
  return {
    major: Number(m[1]) || 0,
    minor: Number(m[2]) || 0,
    patch: Number(m[3]) || 0,
    raz: Number(m[5]) || 0,
    base: `${m[1]}.${m[2]}.${m[3]}${m[4] || ""}`,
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
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function sha256Hex(uint8Array) {
  const hashBuf = await crypto.subtle.digest("SHA-256", uint8Array);
  return Array.from(new Uint8Array(hashBuf))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("")
    .toLowerCase();
}

class RAZUpdateController {
  #initialized = false;
  #overlay = null;
  #latestInfo = null;
  #pendingDeltaFiles = [];
  #isMajorUpdate = true;
  #isDownloading = false;

  init() {
    if (this.#initialized) return;
    this.#initialized = true;

    const helpItem = document.getElementById("raz-check-updates");
    if (helpItem) {
      helpItem.addEventListener("command", () => this.checkNow({ manual: true }));
    }

    setTimeout(() => this.#autoCheckIfDue(), 8000);
  }

  get #currentTag() {
    try {
      return Services.prefs.getStringPref("razberry.update.current-tag", CURRENT_DEFAULT_TAG);
    } catch {
      return CURRENT_DEFAULT_TAG;
    }
  }

  get #installDir() {
    return Services.dirsvc.get("GreD", Ci.nsIFile).path;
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

        if (data?.tag && data?.downloadUrl) {
          return {
            tag: data.tag,
            version: data.version || data.tag,
            baseVersion: data.baseVersion || parseRazVersion(data.tag).base,
            updateType: data.updateType || "major",
            downloadUrl: data.downloadUrl,
            sha256: data.sha256 || "",
            sizeBytes: data.sizeBytes || 0,
            deltaFiles: Array.isArray(data.deltaFiles) ? data.deltaFiles : [],
            notesUrl: data.notesUrl || "https://github.com/razcreativestudio/razberry/releases/latest",
            notes: data.notes || "",
          };
        }

        if (data?.tag_name && Array.isArray(data?.assets)) {
          const setupAsset = data.assets.find(a => a.name === "RAZBerrySetup.exe");
          if (setupAsset) {
            return {
              tag: data.tag_name,
              version: data.tag_name.replace(/^v/i, ""),
              baseVersion: parseRazVersion(data.tag_name).base,
              updateType: "major",
              downloadUrl: setupAsset.browser_download_url,
              sha256: "",
              sizeBytes: setupAsset.size || 0,
              deltaFiles: [],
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

  /**
   * Membandingkan SHA-256 file lokal dengan manifest deltaFiles.
   * Hanya file yang berbeda atau belum ada yang akan diunduh.
   */
  async #computeChangedFiles(latest) {
    const curBase = parseRazVersion(this.#currentTag).base;
    const isMajor =
      latest.updateType === "major" ||
      !latest.deltaFiles?.length ||
      (latest.baseVersion && curBase && latest.baseVersion !== curBase);

    if (isMajor) {
      return { isMajor: true, changedFiles: [], totalBytes: latest.sizeBytes || 0 };
    }

    const installDir = this.#installDir;
    const changed = [];
    let totalBytes = 0;

    for (const file of latest.deltaFiles) {
      if (!file?.path || !file?.url) continue;
      const localPath = PathUtils.join(installDir, ...file.path.split("/"));
      let needsUpdate = true;

      try {
        if (await IOUtils.exists(localPath)) {
          const bytes = await IOUtils.read(localPath);
          const localHash = await sha256Hex(bytes);
          if (file.sha256 && localHash === file.sha256.toLowerCase()) {
            needsUpdate = false;
          }
        }
      } catch {
        needsUpdate = true;
      }

      if (needsUpdate) {
        changed.push(file);
        totalBytes += file.sizeBytes || 0;
      }
    }

    return { isMajor: false, changedFiles: changed, totalBytes };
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
            <div class="raz-upd-ver-row">
              <span>Mode Pembaruan:</span>
              <strong id="raz-upd-mode">-</strong>
            </div>
          </div>
          <div id="raz-upd-status" class="raz-upd-card">Memeriksa pembaruan dari GitHub Update Server...</div>
          <div id="raz-upd-progress-wrap" class="raz-upd-card" hidden="true">
            <div class="raz-upd-progress-track">
              <div id="raz-upd-progress-fill" class="raz-upd-progress-fill"></div>
            </div>
            <div id="raz-upd-progress-text" class="raz-upd-notes">Menyiapkan unduhan...</div>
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
      overlay.querySelector("#raz-upd-mode").textContent = "-";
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

    if (!hasUpdate) {
      modal.querySelector("#raz-upd-mode").textContent = "Sudah terbaru";
      modal.querySelector("#raz-upd-status").textContent =
        "RAZBerry Browser kamu sudah menggunakan versi terbaru!";
      modal.removeAttribute("hidden");
      return;
    }

    const diff = await this.#computeChangedFiles(latest);
    this.#isMajorUpdate = diff.isMajor;
    this.#pendingDeltaFiles = diff.changedFiles;

    const btnInstall = modal.querySelector("#raz-upd-install");
    const statusEl = modal.querySelector("#raz-upd-status");
    statusEl.innerHTML = "";
    const notesEl = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    notesEl.className = "raz-upd-notes";

    if (!diff.isMajor && diff.changedFiles.length === 0) {
      modal.querySelector("#raz-upd-mode").textContent = "File sudah sinkron";
      notesEl.textContent = "Seluruh file lokal sudah sama persis dengan rilis terbaru.";
      statusEl.appendChild(notesEl);
      modal.removeAttribute("hidden");
      return;
    }

    if (diff.isMajor) {
      modal.querySelector("#raz-upd-mode").textContent =
        `Update Besar (${formatMB(diff.totalBytes)})`;
      btnInstall.textContent = "Download & Install Full";
      notesEl.textContent =
        `Pembaruan besar ${latest.tag} tersedia.\n\n${latest.notes}`;
    } else {
      const fileList = diff.changedFiles.map(f => `• ${f.path} (${formatMB(f.sizeBytes)})`).join("\n");
      modal.querySelector("#raz-upd-mode").textContent =
        `Update File (${diff.changedFiles.length} file • ${formatMB(diff.totalBytes)})`;
      btnInstall.textContent = "Update & Restart";
      notesEl.textContent =
        `Hanya ${diff.changedFiles.length} file yang berubah:\n${fileList}\n\n${latest.notes}`;
    }

    statusEl.appendChild(notesEl);
    btnInstall.hidden = false;
    modal.querySelector("#raz-upd-skip").hidden = false;
    modal.removeAttribute("hidden");
  }

  async #downloadBytes(url, expectedSha256, onChunk) {
    const resp = await fetch(url, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const total = Number(resp.headers.get("content-length")) || 0;
    const reader = resp.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      onChunk(received, total);
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }

    if (expectedSha256 && crypto?.subtle) {
      const hashHex = await sha256Hex(merged);
      if (hashHex !== expectedSha256.toLowerCase()) {
        throw new Error("Verifikasi SHA-256 gagal! File unduhan korup.");
      }
    }

    return merged;
  }

  async #downloadAndInstall() {
    if (this.#isDownloading || !this.#latestInfo) return;
    this.#isDownloading = true;

    const modal = this.#ensureModal();
    const btnInstall = modal.querySelector("#raz-upd-install");
    const progWrap = modal.querySelector("#raz-upd-progress-wrap");
    const progFill = modal.querySelector("#raz-upd-progress-fill");
    const progText = modal.querySelector("#raz-upd-progress-text");

    btnInstall.disabled = true;
    progWrap.hidden = false;
    progFill.style.width = "0%";

    try {
      if (this.#isMajorUpdate) {
        // Update besar: unduh & jalankan RAZBerrySetup.exe penuh
        progText.textContent = "Mengunduh installer penuh RAZBerrySetup.exe...";
        const merged = await this.#downloadBytes(
          this.#latestInfo.downloadUrl,
          this.#latestInfo.sha256,
          (rec, tot) => {
            const denom = tot || this.#latestInfo.sizeBytes || 0;
            if (denom > 0) {
              const pct = Math.min(100, Math.round((rec / denom) * 100));
              progFill.style.width = `${pct}%`;
              progText.textContent = `Mengunduh: ${formatMB(rec)} / ${formatMB(denom)} (${pct}%)`;
            }
          }
        );

        const setupPath = PathUtils.join(
          PathUtils.tempDir,
          `RAZBerrySetup_${this.#latestInfo.tag}.exe`
        );
        await IOUtils.write(setupPath, merged);
        progFill.style.width = "100%";
        progText.textContent = "Unduhan selesai! Menjalankan installer...";

        const nsFile = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        nsFile.initWithPath(setupPath);
        nsFile.launch();
      } else {
        // Update inkremental: hanya unduh file yang berubah ke folder staging %TEMP%
        const stageDir = PathUtils.join(
          PathUtils.tempDir,
          `razberry-delta-${this.#latestInfo.tag}`
        );
        await IOUtils.makeDirectory(stageDir, { ignoreExisting: true });

        const files = this.#pendingDeltaFiles;
        const copyPairs = [];

        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const pctBase = Math.round((i / files.length) * 100);
          progFill.style.width = `${pctBase}%`;
          progText.textContent = `Mengunduh (${i + 1}/${files.length}): ${f.path}...`;

          const bytes = await this.#downloadBytes(f.url, f.sha256, (rec, tot) => {
            const denom = tot || f.sizeBytes || 0;
            if (denom > 0) {
              const filePct = rec / denom;
              const totalPct = Math.min(98, Math.round(((i + filePct) / files.length) * 100));
              progFill.style.width = `${totalPct}%`;
              progText.textContent = `Mengunduh (${i + 1}/${files.length}): ${f.path} (${formatMB(rec)}/${formatMB(denom)})`;
            }
          });

          const stagedFile = PathUtils.join(stageDir, ...f.path.split("/"));
          await IOUtils.makeDirectory(PathUtils.parent(stagedFile), { ignoreExisting: true });
          await IOUtils.write(stagedFile, bytes);

          const destFile = PathUtils.join(this.#installDir, ...f.path.split("/"));
          copyPairs.push({ src: stagedFile, dst: destFile });
        }

        // Buat skrip PowerShell untuk menukar file setelah razberry.exe tertutup, lalu restart
        const installExe = PathUtils.join(this.#installDir, "razberry.exe");
        const copyCommands = copyPairs
          .map(
            p =>
              `New-Item -ItemType Directory -Path '${PathUtils.parent(p.dst).replace(/'/g, "''")}' -Force | Out-Null; Copy-Item -Path '${p.src.replace(/'/g, "''")}' -Destination '${p.dst.replace(/'/g, "''")}' -Force`
          )
          .join("\n");

        const applyScript = `
$ErrorActionPreference = 'SilentlyContinue'
Start-Sleep -Milliseconds 900
for ($i = 0; $i -lt 30; $i++) {
  if (-not (Get-Process razberry -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 400
}
${copyCommands}
Get-ChildItem "$env:LOCALAPPDATA\\zen", "$env:LOCALAPPDATA\\razberry" -Recurse -Filter "startupCache" | Remove-Item -Recurse -Force
Remove-Item '${stageDir.replace(/'/g, "''")}' -Recurse -Force
Start-Process '${installExe.replace(/'/g, "''")}' -ArgumentList '-app browser\\application.ini' -WorkingDirectory '${this.#installDir.replace(/'/g, "''")}'
`;

        const scriptPath = PathUtils.join(PathUtils.tempDir, "razberry-apply-delta.ps1");
        await IOUtils.writeUTF8(scriptPath, applyScript);

        Services.prefs.setStringPref("razberry.update.current-tag", this.#latestInfo.tag);
        progFill.style.width = "100%";
        progText.textContent = "Update siap! Merestart RAZBerry Browser...";

        const ps = Services.dirsvc.get("SysD", Ci.nsIFile);
        ps.append("WindowsPowerShell");
        ps.append("v1.0");
        ps.append("powershell.exe");
        const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
        proc.init(ps);
        proc.run(
          false,
          ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", scriptPath],
          7
        );

        setTimeout(() => {
          Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit);
        }, 400);
      }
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
