/**
 * ==============================================================================
 * Metadata & Header File
 * Proyek        : RAZBerry Browser
 * File          : RAZSingleFile.mjs
 * Dibuat Pada   : 2026-11-30
 * Author        : RAZ Creative Studio
 * Deskripsi     : Pengendali antarmuka (Chrome UI) fitur RAZBerry SingleFile.
 *                 Menyediakan tombol Page Action di URL Bar, menu konteks klik kanan,
 *                 pintasan Ctrl+Shift+Y, dan Custom Modal bertema Raspberry Pink
 *                 tanpa dialog native alert/confirm/prompt.
 * ==============================================================================
 */

const PREF_PREFIX = "razberry.singlefile.";

const DEFAULT_PREFS = {
  keepScripts: false,
  inlineImages: true,
  inlineStyles: true,
  inlineFrames: true,
  loadDeferredImages: true,
  removeHidden: false,
  compressHtml: false,
  quickSave: false,
};

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

class RAZSingleFileController {
  #initialized = false;
  #modalOverlay = null;
  #isSaving = false;
  #lastSavedPath = null;

  init() {
    if (this.#initialized) return;
    this.#initialized = true;

    this.#bindUIEvents();
    this.#bindKeyboardShortcut();
  }

  #getPref(key) {
    try {
      return Services.prefs.getBoolPref(`${PREF_PREFIX}${key}`, DEFAULT_PREFS[key]);
    } catch {
      return DEFAULT_PREFS[key];
    }
  }

  #setPref(key, val) {
    try {
      Services.prefs.setBoolPref(`${PREF_PREFIX}${key}`, Boolean(val));
    } catch {
      // Abaikan jika gagal menyimpan pref
    }
  }

  #getActiveActor() {
    const browser = gBrowser?.selectedBrowser;
    if (!browser) return null;
    try {
      return browser.browsingContext?.currentWindowGlobal?.getActor("RAZSingleFile");
    } catch {
      return null;
    }
  }

  #isSupportedUrl(url) {
    return /^https?:\/\/|^file:\/\//i.test(url || "");
  }

  #bindUIEvents() {
    // 1. Page Action Button di URL Bar
    const pageActionBtn = document.getElementById("raz-singlefile-page-action");
    if (pageActionBtn) {
      pageActionBtn.addEventListener("command", () => this.openModal());
      pageActionBtn.addEventListener("click", e => {
        if (e.button === 0) this.openModal();
      });
    }

    // 2. Context Menu Klik Kanan Halaman
    const contextMenu = document.getElementById("contentAreaContextMenu");
    if (contextMenu) {
      contextMenu.addEventListener("popupshowing", async () => {
        const url = gBrowser?.currentURI?.spec || "";
        const supported = this.#isSupportedUrl(url);

        const itemSave = document.getElementById("raz-context-singlefile-save");
        const itemSel = document.getElementById("raz-context-singlefile-selection");
        const itemAnnotate = document.getElementById("raz-context-singlefile-annotate");
        const sep = document.getElementById("raz-singlefile-separator");

        if (sep) sep.hidden = !supported;
        if (itemSave) itemSave.hidden = !supported;
        if (itemAnnotate) itemAnnotate.hidden = !supported;

        if (itemSel) {
          itemSel.hidden = true;
          if (supported) {
            const actor = this.#getActiveActor();
            if (actor) {
              try {
                const hasSel = await actor.sendQuery("RAZSingleFile:HasSelection", {});
                itemSel.hidden = !hasSel;
              } catch {
                itemSel.hidden = true;
              }
            }
          }
        }
      });
    }

    document
      .getElementById("raz-context-singlefile-save")
      ?.addEventListener("command", () => this.openModal({ selectionOnly: false }));

    document
      .getElementById("raz-context-singlefile-selection")
      ?.addEventListener("command", () => this.openModal({ selectionOnly: true }));

    document
      .getElementById("raz-context-singlefile-annotate")
      ?.addEventListener("command", () => this.startAnnotationMode());
  }

  #bindKeyboardShortcut() {
    window.addEventListener(
      "keydown",
      e => {
        const mod = AppConstants.platform === "macosx" ? e.metaKey : e.ctrlKey;
        if (mod && e.shiftKey && !e.altKey && e.key?.toLowerCase() === "y") {
          e.preventDefault();
          e.stopPropagation();
          this.openModal();
        }
      },
      true
    );
  }

  #ensureModal() {
    if (this.#modalOverlay) return this.#modalOverlay;

    const overlay = document.createElement("div");
    overlay.id = "raz-singlefile-modal-overlay";
    overlay.setAttribute("hidden", "true");

    overlay.innerHTML = `
      <div class="raz-sf-modal" role="dialog" aria-modal="true" aria-labelledby="raz-sf-modal-title">
        <div class="raz-sf-header">
          <div class="raz-sf-title-wrap">
            <span class="raz-sf-badge">SingleFile</span>
            <span id="raz-sf-modal-title" class="raz-sf-title">Simpan Halaman Mandiri</span>
          </div>
          <button id="raz-sf-close" class="raz-sf-close" title="Tutup">×</button>
        </div>

        <div class="raz-sf-body">
          <div class="raz-sf-page-info">
            <div id="raz-sf-page-title" class="raz-sf-page-title">-</div>
            <div id="raz-sf-page-url" class="raz-sf-page-url">-</div>
          </div>

          <div class="raz-sf-options">
            <label class="raz-sf-option" id="raz-sf-opt-selection-wrap" hidden>
              <span>Simpan Teks Terpilih Saja (Selection Only)</span>
              <input type="checkbox" id="raz-sf-opt-selectionOnly" />
            </label>
            <label class="raz-sf-option">
              <span>Hapus Script JS (Lebih Aman &amp; Stabil Offline)</span>
              <input type="checkbox" id="raz-sf-opt-keepScripts-inverted" />
            </label>
            <label class="raz-sf-option">
              <span>Sematkan Gambar, CSS &amp; Font (Base64)</span>
              <input type="checkbox" id="raz-sf-opt-inlineAssets" />
            </label>
            <label class="raz-sf-option">
              <span>Sematkan Nested Iframe</span>
              <input type="checkbox" id="raz-sf-opt-inlineFrames" />
            </label>
            <label class="raz-sf-option">
              <span>Muat Gambar Lazy-Load Otomatis</span>
              <input type="checkbox" id="raz-sf-opt-loadDeferredImages" />
            </label>
            <label class="raz-sf-option">
              <span>Hapus Elemen Tersembunyi</span>
              <input type="checkbox" id="raz-sf-opt-removeHidden" />
            </label>
            <label class="raz-sf-option">
              <span>Kompres Spasi HTML</span>
              <input type="checkbox" id="raz-sf-opt-compressHtml" />
            </label>
            <label class="raz-sf-option">
              <span>Quick Save langsung ke folder Downloads</span>
              <input type="checkbox" id="raz-sf-opt-quickSave" />
            </label>
          </div>

          <div id="raz-sf-progress-box" class="raz-sf-progress-box" hidden>
            <div class="raz-sf-progress-track">
              <div id="raz-sf-progress-fill" class="raz-sf-progress-fill"></div>
            </div>
            <div id="raz-sf-progress-text" class="raz-sf-progress-text">Menyiapkan capture...</div>
          </div>

          <div id="raz-sf-result-box" class="raz-sf-result-box" hidden>
            <div class="raz-sf-result-title">Halaman Berhasil Disimpan!</div>
            <div id="raz-sf-result-meta" class="raz-sf-result-meta"></div>
            <div class="raz-sf-btn-group">
              <button id="raz-sf-open-file" class="raz-sf-btn raz-sf-btn-primary">Buka File</button>
              <button id="raz-sf-reveal-file" class="raz-sf-btn">Lihat di Folder</button>
            </div>
          </div>

          <div id="raz-sf-error-box" class="raz-sf-error-box" hidden></div>
        </div>

        <div class="raz-sf-footer">
          <button id="raz-sf-btn-annotate" class="raz-sf-btn">Anotasi Halaman</button>
          <div class="raz-sf-btn-group">
            <button id="raz-sf-btn-cancel" class="raz-sf-btn">Tutup</button>
            <button id="raz-sf-btn-save" class="raz-sf-btn raz-sf-btn-primary">Simpan HTML</button>
          </div>
        </div>
      </div>
    `;

    document.documentElement.appendChild(overlay);
    this.#modalOverlay = overlay;

    // Tutup modal saat klik backdrop atau tombol close
    overlay.addEventListener("click", e => {
      if (e.target === overlay && !this.#isSaving) {
        this.closeModal();
      }
    });
    overlay.querySelector("#raz-sf-close").addEventListener("click", () => {
      if (!this.#isSaving) this.closeModal();
    });
    overlay.querySelector("#raz-sf-btn-cancel").addEventListener("click", () => {
      if (!this.#isSaving) this.closeModal();
    });

    // Simpan perubahan opsi ke prefs
    const syncPref = (elId, prefKey, invert = false) => {
      overlay.querySelector(`#${elId}`).addEventListener("change", e => {
        this.#setPref(prefKey, invert ? !e.target.checked : e.target.checked);
      });
    };
    syncPref("raz-sf-opt-keepScripts-inverted", "keepScripts", true);
    syncPref("raz-sf-opt-inlineFrames", "inlineFrames");
    syncPref("raz-sf-opt-loadDeferredImages", "loadDeferredImages");
    syncPref("raz-sf-opt-removeHidden", "removeHidden");
    syncPref("raz-sf-opt-compressHtml", "compressHtml");
    syncPref("raz-sf-opt-quickSave", "quickSave");
    overlay.querySelector("#raz-sf-opt-inlineAssets").addEventListener("change", e => {
      this.#setPref("inlineImages", e.target.checked);
      this.#setPref("inlineStyles", e.target.checked);
    });

    overlay.querySelector("#raz-sf-btn-save").addEventListener("click", () => {
      this.executeSave();
    });
    overlay.querySelector("#raz-sf-btn-annotate").addEventListener("click", () => {
      this.closeModal();
      this.startAnnotationMode();
    });

    overlay.querySelector("#raz-sf-open-file").addEventListener("click", () => {
      this.#getActiveActor()?.sendQuery("RAZSingleFile:OpenFile", {
        filePath: this.#lastSavedPath,
      });
    });
    overlay.querySelector("#raz-sf-reveal-file").addEventListener("click", () => {
      this.#getActiveActor()?.sendQuery("RAZSingleFile:RevealFile", {
        filePath: this.#lastSavedPath,
      });
    });

    return overlay;
  }

  async openModal({ selectionOnly = false } = {}) {
    const overlay = this.#ensureModal();
    const url = gBrowser?.currentURI?.spec || "";
    const title = gBrowser?.selectedBrowser?.contentTitle || "Halaman Tanpa Judul";

    overlay.querySelector("#raz-sf-page-title").textContent = title;
    overlay.querySelector("#raz-sf-page-url").textContent = url;

    // Reset state UI
    overlay.querySelector("#raz-sf-progress-box").hidden = true;
    overlay.querySelector("#raz-sf-result-box").hidden = true;
    const errBox = overlay.querySelector("#raz-sf-error-box");
    errBox.hidden = true;

    const supported = this.#isSupportedUrl(url);
    overlay.querySelector("#raz-sf-btn-save").disabled = !supported;
    overlay.querySelector("#raz-sf-btn-annotate").disabled = !supported;
    if (!supported) {
      errBox.textContent =
        "Halaman sistem browser (about:/chrome:) tidak dapat disimpan dengan SingleFile. Buka halaman web HTTP/HTTPS terlebih dahulu.";
      errBox.hidden = false;
    }

    // Muat state preferensi
    overlay.querySelector("#raz-sf-opt-keepScripts-inverted").checked = !this.#getPref("keepScripts");
    overlay.querySelector("#raz-sf-opt-inlineAssets").checked =
      this.#getPref("inlineImages") && this.#getPref("inlineStyles");
    overlay.querySelector("#raz-sf-opt-inlineFrames").checked = this.#getPref("inlineFrames");
    overlay.querySelector("#raz-sf-opt-loadDeferredImages").checked = this.#getPref("loadDeferredImages");
    overlay.querySelector("#raz-sf-opt-removeHidden").checked = this.#getPref("removeHidden");
    overlay.querySelector("#raz-sf-opt-compressHtml").checked = this.#getPref("compressHtml");
    overlay.querySelector("#raz-sf-opt-quickSave").checked = this.#getPref("quickSave");

    // Cek apakah ada teks terseleksi
    const selWrap = overlay.querySelector("#raz-sf-opt-selection-wrap");
    const selCheck = overlay.querySelector("#raz-sf-opt-selectionOnly");
    selWrap.hidden = true;
    selCheck.checked = false;
    if (supported) {
      const actor = this.#getActiveActor();
      if (actor) {
        try {
          const hasSel = await actor.sendQuery("RAZSingleFile:HasSelection", {});
          if (hasSel) {
            selWrap.hidden = false;
            selCheck.checked = Boolean(selectionOnly);
          }
        } catch {
          // Abaikan
        }
      }
    }

    overlay.removeAttribute("hidden");
  }

  closeModal() {
    if (this.#modalOverlay) {
      this.#modalOverlay.setAttribute("hidden", "true");
    }
  }

  onProgress({ current, total, detail }) {
    if (!this.#modalOverlay) return;
    const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((current / total) * 100))) : 0;
    this.#modalOverlay.querySelector("#raz-sf-progress-fill").style.width = `${pct}%`;
    this.#modalOverlay.querySelector("#raz-sf-progress-text").textContent =
      detail || `Memproses (${pct}%)...`;
  }

  async onAnnotationAction({ action }) {
    if (action === "save") {
      await this.openModal();
      await this.executeSave();
    }
  }

  async startAnnotationMode() {
    const actor = this.#getActiveActor();
    if (!actor) return;
    await actor.sendQuery("RAZSingleFile:StartAnnotate", {});
  }

  async executeSave() {
    if (this.#isSaving) return;
    const overlay = this.#ensureModal();
    const actor = this.#getActiveActor();
    if (!actor) return;

    this.#isSaving = true;
    const btnSave = overlay.querySelector("#raz-sf-btn-save");
    const btnAnnotate = overlay.querySelector("#raz-sf-btn-annotate");
    const progressBox = overlay.querySelector("#raz-sf-progress-box");
    const resultBox = overlay.querySelector("#raz-sf-result-box");
    const errorBox = overlay.querySelector("#raz-sf-error-box");

    btnSave.disabled = true;
    btnAnnotate.disabled = true;
    resultBox.hidden = true;
    errorBox.hidden = true;
    progressBox.hidden = false;
    this.onProgress({ current: 2, total: 100, detail: "Memulai SingleFile engine..." });

    const options = {
      selectionOnly: overlay.querySelector("#raz-sf-opt-selectionOnly").checked,
      keepScripts: !overlay.querySelector("#raz-sf-opt-keepScripts-inverted").checked,
      inlineImages: overlay.querySelector("#raz-sf-opt-inlineAssets").checked,
      inlineStyles: overlay.querySelector("#raz-sf-opt-inlineAssets").checked,
      inlineFrames: overlay.querySelector("#raz-sf-opt-inlineFrames").checked,
      loadDeferredImages: overlay.querySelector("#raz-sf-opt-loadDeferredImages").checked,
      removeHidden: overlay.querySelector("#raz-sf-opt-removeHidden").checked,
      compressHtml: overlay.querySelector("#raz-sf-opt-compressHtml").checked,
      quickSave: overlay.querySelector("#raz-sf-opt-quickSave").checked,
    };

    try {
      const res = await actor.sendQuery("RAZSingleFile:Capture", options);
      progressBox.hidden = true;

      if (res?.canceled) {
        // User membatalkan Save As picker
      } else if (res?.ok) {
        this.#lastSavedPath = res.filePath;
        overlay.querySelector("#raz-sf-result-meta").textContent =
          `${res.fileName} (${formatBytes(res.byteLength)}) • ${(res.elapsedMs / 1000).toFixed(2)} dtk`;
        resultBox.hidden = false;
      } else {
        errorBox.textContent = res?.error || "Terjadi kesalahan saat menyimpan halaman.";
        errorBox.hidden = false;
      }
    } catch (err) {
      progressBox.hidden = true;
      errorBox.textContent = err?.message || "Komunikasi dengan halaman terputus.";
      errorBox.hidden = false;
    } finally {
      this.#isSaving = false;
      btnSave.disabled = false;
      btnAnnotate.disabled = false;
    }
  }
}

window.gRAZSingleFile = new RAZSingleFileController();

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", () => window.gRAZSingleFile.init(), {
    once: true,
  });
} else {
  window.gRAZSingleFile.init();
}
