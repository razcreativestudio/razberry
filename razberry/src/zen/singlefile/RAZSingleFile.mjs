/**
 * ==============================================================================
 * Metadata & Header File
 * Proyek        : RAZBerry Browser
 * File          : RAZSingleFile.mjs
 * Dibuat Pada   : 2026-11-30
 * Diperbarui    : 2026-12-01 (Submenu SingleFile lengkap: Save Tab/Tabs, Auto-save,
 *                 Batch URLs, Pending Saves Queue, & Save to ZIP)
 * Author        : RAZ Creative Studio
 * Deskripsi     : Pengendali antarmuka (Chrome UI) fitur RAZBerry SingleFile.
 *                 Menyediakan submenu SingleFile di klik kanan, tombol URL Bar,
 *                 shortcut Ctrl+Shift+Y, Auto-save listener, Batch URLs,
 *                 dan antrean Pending Saves bertema Black-Pink Raspberry.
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
  saveAsZip: false,
};

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

class RAZSingleFileController {
  #initialized = false;
  #modalOverlay = null;
  #extraOverlay = null;
  #isSaving = false;
  #lastSavedPath = null;
  #autoSaveMode = "disabled"; // "disabled" | "tab" | "unpinned" | "all"
  #autoSavedTabId = null;
  #queue = [];
  #queueRunning = false;

  init() {
    if (this.#initialized) return;
    this.#initialized = true;

    try {
      this.#autoSaveMode = Services.prefs.getStringPref(
        `${PREF_PREFIX}autoSaveMode`,
        "disabled"
      );
    } catch {
      this.#autoSaveMode = "disabled";
    }

    this.#bindUIEvents();
    this.#bindKeyboardShortcut();
    this.#bindAutoSaveListener();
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

  #getActorForBrowser(browser) {
    if (!browser) return null;
    try {
      return browser.browsingContext?.currentWindowGlobal?.getActor("RAZSingleFile");
    } catch {
      return null;
    }
  }

  #getActiveActor() {
    return this.#getActorForBrowser(gBrowser?.selectedBrowser);
  }

  #isSupportedUrl(url) {
    return /^https?:\/\/|^file:\/\//i.test(url || "");
  }

  /**
   * Membuka file hasil simpanan langsung dari Chrome process (tanpa bergantung pada actor tab).
   * File .html dibuka di tab baru RAZBerry; file .zip dibuka dengan aplikasi default Windows.
   */
  #openSavedFile(filePath) {
    if (!filePath) return;
    try {
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(filePath);
      if (!file.exists()) return;
      if (/\.html?$/i.test(filePath) && gBrowser?.addTrustedTab) {
        const uri = Services.io.newFileURI(file).spec;
        gBrowser.selectedTab = gBrowser.addTrustedTab(uri);
      } else {
        file.launch();
      }
    } catch (err) {
      console.error("[RAZSingleFile] Gagal membuka file:", err);
    }
  }

  /**
   * Membuka folder lokasi file di Windows Explorer dan menyorot filenya.
   */
  #revealSavedFile(filePath) {
    if (!filePath) return;
    try {
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(filePath);
      if (!file.exists()) return;
      try {
        file.reveal();
      } catch {
        file.parent?.launch();
      }
    } catch (err) {
      console.error("[RAZSingleFile] Gagal membuka folder:", err);
    }
  }

  #buildOptions({ saveAsZip = null, selectionOnly = false, quickSave = null } = {}) {
    return {
      saveAsZip: saveAsZip !== null ? Boolean(saveAsZip) : this.#getPref("saveAsZip"),
      selectionOnly: Boolean(selectionOnly),
      keepScripts: this.#getPref("keepScripts"),
      inlineImages: this.#getPref("inlineImages"),
      inlineStyles: this.#getPref("inlineStyles"),
      inlineFrames: this.#getPref("inlineFrames"),
      loadDeferredImages: this.#getPref("loadDeferredImages"),
      removeHidden: this.#getPref("removeHidden"),
      compressHtml: this.#getPref("compressHtml"),
      quickSave: quickSave !== null ? Boolean(quickSave) : this.#getPref("quickSave"),
    };
  }

  #bindUIEvents() {
    // 1. Page Action Button di URL Bar
    const pageActionBtn = document.getElementById("raz-singlefile-page-action");
    if (pageActionBtn) {
      pageActionBtn.addEventListener("click", e => {
        if (e.button === 0) this.openModal();
      });
    }

    // 2. Context Menu Klik Kanan Halaman (Submenu SingleFile)
    const contextMenu = document.getElementById("contentAreaContextMenu");
    if (contextMenu) {
      contextMenu.addEventListener("popupshowing", async e => {
        if (e.target !== contextMenu) return;
        const url = gBrowser?.currentURI?.spec || "";
        const supported = this.#isSupportedUrl(url);

        const setDisabled = (id, disabled) => {
          const el = document.getElementById(id);
          if (el) el.disabled = Boolean(disabled);
        };

        setDisabled("raz-sf-ctx-save", !supported);
        setDisabled("raz-sf-ctx-save-zip", !supported);
        setDisabled("raz-sf-ctx-annotate", !supported);
        setDisabled("raz-sf-ctx-selection", true);

        // Sinkronkan radio button Auto-save
        const modeMap = {
          disabled: "raz-sf-autosave-disabled",
          tab: "raz-sf-autosave-tab",
          unpinned: "raz-sf-autosave-unpinned",
          all: "raz-sf-autosave-all",
        };
        for (const [mode, elId] of Object.entries(modeMap)) {
          const item = document.getElementById(elId);
          if (item) {
            if (this.#autoSaveMode === mode) item.setAttribute("checked", "true");
            else item.removeAttribute("checked");
          }
        }

        if (supported) {
          const actor = this.#getActiveActor();
          if (actor) {
            try {
              const hasSel = await actor.sendQuery("RAZSingleFile:HasSelection", {});
              setDisabled("raz-sf-ctx-selection", !hasSel);
            } catch {
              setDisabled("raz-sf-ctx-selection", true);
            }
          }
        }
      });

      // Attach langsung di menupopup submenu SingleFile agar 100% tertangkap
      const sfPopup = document.getElementById("raz-singlefile-menupopup");
      (sfPopup || contextMenu).addEventListener("command", e => {
        switch (e.target?.id) {
          case "raz-sf-ctx-save":
            this.quickSaveActivePage({ saveAsZip: false, selectionOnly: false });
            break;
          case "raz-sf-ctx-save-zip":
            this.quickSaveActivePage({ saveAsZip: true, selectionOnly: false });
            break;
          case "raz-sf-ctx-annotate":
            this.startAnnotationMode();
            break;
          case "raz-sf-ctx-selection":
            this.quickSaveActivePage({ saveAsZip: false, selectionOnly: true });
            break;
          case "raz-sf-ctx-selected-tabs":
            this.saveTabs(gBrowser?.selectedTabs || []);
            break;
          case "raz-sf-ctx-unpinned-tabs":
            this.saveTabs(Array.from(gBrowser?.tabs || []).filter(t => !t.pinned));
            break;
          case "raz-sf-ctx-all-tabs":
            this.saveTabs(Array.from(gBrowser?.tabs || []));
            break;
          case "raz-sf-autosave-disabled":
            this.#setAutoSaveMode("disabled");
            break;
          case "raz-sf-autosave-tab":
            this.#setAutoSaveMode("tab");
            break;
          case "raz-sf-autosave-unpinned":
            this.#setAutoSaveMode("unpinned");
            break;
          case "raz-sf-autosave-all":
            this.#setAutoSaveMode("all");
            break;
          case "raz-sf-ctx-batch-urls":
            this.openBatchModal();
            break;
          case "raz-sf-ctx-pending-saves":
            this.openQueueModal();
            break;
        }
      });
    }
  }

  #setAutoSaveMode(mode) {
    this.#autoSaveMode = mode;
    this.#autoSavedTabId = mode === "tab" ? gBrowser?.selectedTab : null;
    try {
      Services.prefs.setStringPref(`${PREF_PREFIX}autoSaveMode`, mode);
    } catch {
      // Abaikan
    }
  }

  #bindAutoSaveListener() {
    if (!gBrowser?.addTabsProgressListener) return;
    const listener = {
      onStateChange: (browser, webProgress, request, stateFlags, status) => {
        if (this.#autoSaveMode === "disabled") return;
        const isStop =
          (stateFlags & Ci.nsIWebProgressListener.STATE_STOP) &&
          (stateFlags & Ci.nsIWebProgressListener.STATE_IS_NETWORK);
        if (!isStop || !webProgress?.isTopLevel) return;

        const url = browser?.currentURI?.spec || "";
        if (!this.#isSupportedUrl(url)) return;

        const tab = gBrowser.getTabForBrowser(browser);
        if (!tab) return;

        if (this.#autoSaveMode === "tab" && tab !== (this.#autoSavedTabId || gBrowser.selectedTab)) {
          return;
        }
        if (this.#autoSaveMode === "unpinned" && tab.pinned) {
          return;
        }

        this.enqueueBrowserSave(browser, { quickSave: true });
      },
    };
    gBrowser.addTabsProgressListener(listener);
  }

  #bindKeyboardShortcut() {
    window.addEventListener(
      "keydown",
      e => {
        const isMac = globalThis.AppConstants?.platform === "macosx";
        const mod = isMac ? e.metaKey : e.ctrlKey;
        if (mod && e.shiftKey && !e.altKey && e.key?.toLowerCase() === "y") {
          e.preventDefault();
          e.stopPropagation();
          this.openModal();
        }
      },
      true
    );
  }

  /**
   * Langsung simpan halaman aktif ke folder Downloads tanpa perlu klik modal tambahan.
   */
  quickSaveActivePage({ saveAsZip = false, selectionOnly = false } = {}) {
    const browser = gBrowser?.selectedBrowser;
    const url = browser?.currentURI?.spec || "";
    if (!this.#isSupportedUrl(url)) {
      this.openQueueModal("Halaman sistem browser tidak dapat disimpan dengan SingleFile.");
      return;
    }
    this.enqueueBrowserSave(browser, {
      saveAsZip,
      selectionOnly,
      quickSave: true,
    });
    this.openQueueModal();
  }

  saveTabs(tabs) {
    const validTabs = (tabs || []).filter(t =>
      this.#isSupportedUrl(t?.linkedBrowser?.currentURI?.spec)
    );
    if (validTabs.length === 0) {
      this.openQueueModal("Tidak ada tab halaman web yang bisa disimpan.");
      return;
    }
    for (const tab of validTabs) {
      this.enqueueBrowserSave(tab.linkedBrowser, { quickSave: true });
    }
    this.openQueueModal();
  }

  enqueueBrowserSave(browser, overrides = {}) {
    const url = browser?.currentURI?.spec || "";
    const title = browser?.contentTitle || url || "Halaman";
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.#queue.unshift({
      id,
      title,
      url,
      browser,
      options: this.#buildOptions(overrides),
      status: "pending", // pending | running | done | error
      detail: "Menunggu giliran...",
      filePath: null,
      fileName: null,
    });
    this.#renderQueueIfOpen();
    this.#processQueue();
  }

  async #processQueue() {
    if (this.#queueRunning) return;
    this.#queueRunning = true;
    try {
      while (true) {
        const nextItem = [...this.#queue].reverse().find(i => i.status === "pending");
        if (!nextItem) break;

        nextItem.status = "running";
        nextItem.detail = "Sedang memproses halaman & aset...";
        this.#renderQueueIfOpen();

        try {
          let actor = null;
          let tempTab = null;

          if (nextItem.browser) {
            actor = this.#getActorForBrowser(nextItem.browser);
          } else if (nextItem.url) {
            // Mode Batch URL: buka di tab background sementara, tunggu load, capture, lalu tutup
            tempTab = gBrowser.addTab(nextItem.url, {
              inBackground: true,
              triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
            });
            await this.#waitForTabLoad(tempTab.linkedBrowser);
            actor = this.#getActorForBrowser(tempTab.linkedBrowser);
          }

          if (!actor) {
            throw new Error("Halaman tidak siap / tidak didukung.");
          }

          const res = await actor.sendQuery("RAZSingleFile:Capture", nextItem.options);
          if (tempTab) {
            gBrowser.removeTab(tempTab);
          }

          if (res?.ok) {
            nextItem.status = "done";
            nextItem.filePath = res.filePath;
            nextItem.fileName = res.fileName;
            nextItem.detail = `${res.fileName} (${formatBytes(res.byteLength)})`;
          } else {
            nextItem.status = "error";
            nextItem.detail = res?.error || "Gagal menyimpan";
          }
        } catch (err) {
          nextItem.status = "error";
          nextItem.detail = err?.message || "Gagal memproses";
        }
        this.#renderQueueIfOpen();
      }
    } finally {
      this.#queueRunning = false;
    }
  }

  #waitForTabLoad(browser, timeoutMs = 20000) {
    return new Promise(resolve => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        try {
          browser.removeProgressListener(listener);
        } catch {
          // Abaikan
        }
        setTimeout(resolve, 400);
      };
      const listener = {
        QueryInterface: ChromeUtils.generateQI([
          "nsIWebProgressListener",
          "nsISupportsWeakReference",
        ]),
        onStateChange: (wp, req, flags) => {
          if (
            wp?.isTopLevel &&
            (flags & Ci.nsIWebProgressListener.STATE_STOP) &&
            (flags & Ci.nsIWebProgressListener.STATE_IS_NETWORK)
          ) {
            done();
          }
        },
      };
      try {
        browser.addProgressListener(listener, Ci.nsIWebProgress.NOTIFY_STATE_NETWORK);
      } catch {
        // Fallback timeout
      }
      setTimeout(done, timeoutMs);
    });
  }

  #ensureModal() {
    if (this.#modalOverlay) return this.#modalOverlay;

    const overlay = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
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

          <div class="raz-sf-format-row">
            <label class="raz-sf-format-pill">
              <input type="radio" name="raz-sf-format" id="raz-sf-fmt-html" value="html" checked="checked" />
              <span>SingleFile (.html)</span>
            </label>
            <label class="raz-sf-format-pill">
              <input type="radio" name="raz-sf-format" id="raz-sf-fmt-zip" value="zip" />
              <span>Arsip Aset (.zip)</span>
            </label>
          </div>

          <div class="raz-sf-options">
            <label class="raz-sf-option" id="raz-sf-opt-selection-wrap" hidden="true">
              <span>Simpan Teks Terpilih Saja (Selection Only)</span>
              <input type="checkbox" id="raz-sf-opt-selectionOnly" />
            </label>
            <label class="raz-sf-option">
              <span>Hapus Script JS (Lebih Aman &amp; Stabil Offline)</span>
              <input type="checkbox" id="raz-sf-opt-keepScripts-inverted" />
            </label>
            <label class="raz-sf-option">
              <span>Sematkan Gambar, CSS &amp; Font</span>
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

          <div id="raz-sf-progress-box" class="raz-sf-progress-box" hidden="true">
            <div class="raz-sf-progress-track">
              <div id="raz-sf-progress-fill" class="raz-sf-progress-fill"></div>
            </div>
            <div id="raz-sf-progress-text" class="raz-sf-progress-text">Menyiapkan capture...</div>
          </div>

          <div id="raz-sf-result-box" class="raz-sf-result-box" hidden="true">
            <div class="raz-sf-result-title">Halaman Berhasil Disimpan!</div>
            <div id="raz-sf-result-meta" class="raz-sf-result-meta"></div>
            <div class="raz-sf-btn-group">
              <button id="raz-sf-open-file" class="raz-sf-btn raz-sf-btn-primary">Buka File</button>
              <button id="raz-sf-reveal-file" class="raz-sf-btn">Lihat di Folder</button>
            </div>
          </div>

          <div id="raz-sf-error-box" class="raz-sf-error-box" hidden="true"></div>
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

    const mountTarget = document.getElementById("browser") || document.documentElement;
    mountTarget.appendChild(overlay);
    this.#modalOverlay = overlay;

    overlay.addEventListener("click", e => {
      if (e.target === overlay && !this.#isSaving) this.closeModal();
    });
    overlay.querySelector("#raz-sf-close").addEventListener("click", () => {
      if (!this.#isSaving) this.closeModal();
    });
    overlay.querySelector("#raz-sf-btn-cancel").addEventListener("click", () => {
      if (!this.#isSaving) this.closeModal();
    });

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

    const updateSaveBtnLabel = () => {
      const isZip = overlay.querySelector("#raz-sf-fmt-zip").checked;
      this.#setPref("saveAsZip", isZip);
      overlay.querySelector("#raz-sf-btn-save").textContent = isZip
        ? "Simpan ZIP"
        : "Simpan HTML";
    };
    overlay.querySelector("#raz-sf-fmt-html").addEventListener("change", updateSaveBtnLabel);
    overlay.querySelector("#raz-sf-fmt-zip").addEventListener("change", updateSaveBtnLabel);

    overlay.querySelector("#raz-sf-btn-save").addEventListener("click", () => {
      this.executeSave();
    });
    overlay.querySelector("#raz-sf-btn-annotate").addEventListener("click", () => {
      this.closeModal();
      this.startAnnotationMode();
    });

    overlay.querySelector("#raz-sf-open-file").addEventListener("click", () => {
      this.#openSavedFile(this.#lastSavedPath);
    });
    overlay.querySelector("#raz-sf-reveal-file").addEventListener("click", () => {
      this.#revealSavedFile(this.#lastSavedPath);
    });

    return overlay;
  }

  #ensureExtraOverlay() {
    if (this.#extraOverlay) return this.#extraOverlay;
    const overlay = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
    overlay.id = "raz-singlefile-extra-overlay";
    overlay.setAttribute("hidden", "true");
    overlay.addEventListener("click", e => {
      if (e.target === overlay) overlay.setAttribute("hidden", "true");
    });
    const mountTarget = document.getElementById("browser") || document.documentElement;
    mountTarget.appendChild(overlay);
    this.#extraOverlay = overlay;
    return overlay;
  }

  openBatchModal() {
    const overlay = this.#ensureExtraOverlay();
    overlay.innerHTML = `
      <div class="raz-sf-modal" role="dialog" aria-modal="true">
        <div class="raz-sf-header">
          <div class="raz-sf-title-wrap">
            <span class="raz-sf-badge">Batch Save</span>
            <span class="raz-sf-title">Simpan Banyak URL Sekaligus</span>
          </div>
          <button id="raz-sf-extra-close" class="raz-sf-close">×</button>
        </div>
        <div class="raz-sf-body">
          <div class="raz-sf-progress-text">Masukkan daftar URL (satu URL per baris):</div>
          <textarea id="raz-sf-batch-input" class="raz-sf-textarea" placeholder="https://example.com&#10;https://razberry.it-raz.com"></textarea>
          <div class="raz-sf-format-row">
            <label class="raz-sf-format-pill">
              <input type="radio" name="raz-sf-batch-fmt" id="raz-sf-batch-html" value="html" checked="checked" />
              <span>SingleFile (.html)</span>
            </label>
            <label class="raz-sf-format-pill">
              <input type="radio" name="raz-sf-batch-fmt" id="raz-sf-batch-zip" value="zip" />
              <span>Arsip Aset (.zip)</span>
            </label>
          </div>
        </div>
        <div class="raz-sf-footer">
          <span class="raz-sf-progress-text">Otomatis disimpan ke Downloads</span>
          <div class="raz-sf-btn-group">
            <button id="raz-sf-extra-cancel" class="raz-sf-btn">Batal</button>
            <button id="raz-sf-batch-start" class="raz-sf-btn raz-sf-btn-primary">Mulai Batch Save</button>
          </div>
        </div>
      </div>
    `;
    overlay.removeAttribute("hidden");

    const close = () => overlay.setAttribute("hidden", "true");
    overlay.querySelector("#raz-sf-extra-close").addEventListener("click", close);
    overlay.querySelector("#raz-sf-extra-cancel").addEventListener("click", close);
    overlay.querySelector("#raz-sf-batch-start").addEventListener("click", () => {
      const lines = (overlay.querySelector("#raz-sf-batch-input").value || "")
        .split(/\r?\n/)
        .map(s => s.trim())
        .filter(s => this.#isSupportedUrl(s));
      const saveAsZip = overlay.querySelector("#raz-sf-batch-zip").checked;
      close();
      if (lines.length === 0) {
        this.openQueueModal("Tidak ada URL valid (harus diawali http:// atau https://).");
        return;
      }
      for (const url of lines) {
        this.#queue.unshift({
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          title: url,
          url,
          browser: null,
          options: this.#buildOptions({ saveAsZip, quickSave: true }),
          status: "pending",
          detail: "Menunggu giliran...",
          filePath: null,
          fileName: null,
        });
      }
      this.openQueueModal();
      this.#processQueue();
    });
  }

  openQueueModal(notice = "") {
    const overlay = this.#ensureExtraOverlay();
    overlay.innerHTML = `
      <div class="raz-sf-modal" role="dialog" aria-modal="true">
        <div class="raz-sf-header">
          <div class="raz-sf-title-wrap">
            <span class="raz-sf-badge">Queue</span>
            <span class="raz-sf-title">Pending &amp; Completed Saves</span>
          </div>
          <button id="raz-sf-extra-close" class="raz-sf-close">×</button>
        </div>
        <div class="raz-sf-body">
          <div id="raz-sf-queue-notice" class="raz-sf-error-box" hidden="true"></div>
          <div id="raz-sf-queue-list" class="raz-sf-queue-list"></div>
        </div>
        <div class="raz-sf-footer">
          <button id="raz-sf-queue-clear" class="raz-sf-btn">Bersihkan Selesai</button>
          <button id="raz-sf-extra-cancel" class="raz-sf-btn raz-sf-btn-primary">Tutup</button>
        </div>
      </div>
    `;
    if (notice) {
      const n = overlay.querySelector("#raz-sf-queue-notice");
      n.textContent = notice;
      n.hidden = false;
    }
    overlay.removeAttribute("hidden");
    const close = () => overlay.setAttribute("hidden", "true");
    overlay.querySelector("#raz-sf-extra-close").addEventListener("click", close);
    overlay.querySelector("#raz-sf-extra-cancel").addEventListener("click", close);
    overlay.querySelector("#raz-sf-queue-clear").addEventListener("click", () => {
      this.#queue = this.#queue.filter(i => i.status === "pending" || i.status === "running");
      this.#renderQueueIfOpen();
    });
    this.#renderQueueIfOpen();
  }

  #renderQueueIfOpen() {
    if (!this.#extraOverlay || this.#extraOverlay.hasAttribute("hidden")) return;
    const listEl = this.#extraOverlay.querySelector("#raz-sf-queue-list");
    if (!listEl) return;

    if (this.#queue.length === 0) {
      listEl.innerHTML = `<div class="raz-sf-progress-text">Belum ada antrean penyimpanan SingleFile.</div>`;
      return;
    }

    listEl.innerHTML = "";
    const statusLabels = {
      pending: "Menunggu",
      running: "Memproses...",
      done: "Selesai",
      error: "Gagal",
    };

    const nsHtml = "http://www.w3.org/1999/xhtml";
    for (const item of this.#queue) {
      const row = document.createElementNS(nsHtml, "div");
      row.className = "raz-sf-queue-item";

      const top = document.createElementNS(nsHtml, "div");
      top.className = "raz-sf-queue-top";
      const nameSpan = document.createElementNS(nsHtml, "span");
      nameSpan.className = "raz-sf-queue-name";
      nameSpan.textContent = item.title || item.url;
      const badge = document.createElementNS(nsHtml, "span");
      badge.className = "raz-sf-queue-status";
      badge.textContent = statusLabels[item.status] || item.status;
      top.appendChild(nameSpan);
      top.appendChild(badge);

      const sub = document.createElementNS(nsHtml, "div");
      sub.className = "raz-sf-queue-sub";
      sub.textContent = item.detail || item.url;

      row.appendChild(top);
      row.appendChild(sub);

      if (item.status === "done" && item.filePath) {
        const actions = document.createElementNS(nsHtml, "div");
        actions.className = "raz-sf-btn-group";
        const btnOpen = document.createElementNS(nsHtml, "button");
        btnOpen.className = "raz-sf-btn";
        btnOpen.textContent = "Buka";
        btnOpen.addEventListener("click", () => {
          this.#openSavedFile(item.filePath);
        });
        const btnFolder = document.createElementNS(nsHtml, "button");
        btnFolder.className = "raz-sf-btn";
        btnFolder.textContent = "Folder";
        btnFolder.addEventListener("click", () => {
          this.#revealSavedFile(item.filePath);
        });
        actions.appendChild(btnOpen);
        actions.appendChild(btnFolder);
        row.appendChild(actions);
      }

      listEl.appendChild(row);
    }
  }

  async openModal({ selectionOnly = false, saveAsZip = null } = {}) {
    const overlay = this.#ensureModal();
    const url = gBrowser?.currentURI?.spec || "";
    const title = gBrowser?.selectedBrowser?.contentTitle || "Halaman Tanpa Judul";

    overlay.querySelector("#raz-sf-page-title").textContent = title;
    overlay.querySelector("#raz-sf-page-url").textContent = url;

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

    const useZip = saveAsZip !== null ? Boolean(saveAsZip) : this.#getPref("saveAsZip");
    overlay.querySelector("#raz-sf-fmt-zip").checked = useZip;
    overlay.querySelector("#raz-sf-fmt-html").checked = !useZip;
    overlay.querySelector("#raz-sf-btn-save").textContent = useZip
      ? "Simpan ZIP"
      : "Simpan HTML";

    overlay.querySelector("#raz-sf-opt-keepScripts-inverted").checked = !this.#getPref("keepScripts");
    overlay.querySelector("#raz-sf-opt-inlineAssets").checked =
      this.#getPref("inlineImages") && this.#getPref("inlineStyles");
    overlay.querySelector("#raz-sf-opt-inlineFrames").checked = this.#getPref("inlineFrames");
    overlay.querySelector("#raz-sf-opt-loadDeferredImages").checked = this.#getPref("loadDeferredImages");
    overlay.querySelector("#raz-sf-opt-removeHidden").checked = this.#getPref("removeHidden");
    overlay.querySelector("#raz-sf-opt-compressHtml").checked = this.#getPref("compressHtml");
    overlay.querySelector("#raz-sf-opt-quickSave").checked = this.#getPref("quickSave");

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
      saveAsZip: overlay.querySelector("#raz-sf-fmt-zip").checked,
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
        const assetInfo = res.assetCount ? ` • ${res.assetCount} aset` : "";
        overlay.querySelector("#raz-sf-result-meta").textContent =
          `${res.fileName} (${formatBytes(res.byteLength)})${assetInfo} • ${(res.elapsedMs / 1000).toFixed(2)} dtk`;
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
