/**
 * ==============================================================================
 * Metadata & Header File
 * Proyek        : RAZBerry Browser
 * File          : RAZSingleFileChild.sys.mjs
 * Dibuat Pada   : 2026-11-30
 * Author        : RAZ Creative Studio
 * Deskripsi     : JSWindowActorChild untuk fitur RAZBerry SingleFile.
 *                 Bertugas melakukan inspeksi DOM, auto-scroll lazy images,
 *                 mode anotasi interaktif (highlight, hapus elemen, catatan),
 *                 resolusi CSS/font/gambar/iframe menjadi Data URL Base64,
 *                 serta serialisasi dokumen menjadi 1 file HTML mandiri.
 * ==============================================================================
 */

const REMOVED_ATTR = "data-raz-sf-removed";
const ANNOTATOR_HOST_ID = "raz-singlefile-annotator-host";
const MAX_CONCURRENT_FETCH = 8;

export class RAZSingleFileChild extends JSWindowActorChild {
  #annotatorState = null;

  async receiveMessage(message) {
    switch (message.name) {
      case "RAZSingleFile:Capture":
        return this.#capturePage(message.data || {});

      case "RAZSingleFile:StartAnnotate":
        return this.#startAnnotationMode();

      case "RAZSingleFile:StopAnnotate":
        return this.#stopAnnotationMode(message.data?.restoreRemoved ?? true);

      case "RAZSingleFile:HasSelection": {
        const sel = this.contentWindow?.getSelection();
        return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0);
      }

      default:
        return null;
    }
  }

  /**
   * Mengirim update progres ke parent chrome UI agar progress bar selalu akurat.
   */
  #reportProgress(stage, current, total, detail = "") {
    try {
      this.sendAsyncMessage("RAZSingleFile:Progress", {
        stage,
        current,
        total,
        detail,
      });
    } catch {
      // Abaikan jika actor sudah di-destroy saat tab ditutup
    }
  }

  /**
   * Menentukan ekstensi file dari MIME type untuk penamaan aset di mode ZIP.
   */
  #extFromMime(mime, fallback = "bin") {
    const map = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/jpg": "jpg",
      "image/webp": "webp",
      "image/gif": "gif",
      "image/svg+xml": "svg",
      "image/x-icon": "ico",
      "image/vnd.microsoft.icon": "ico",
      "image/avif": "avif",
      "font/woff2": "woff2",
      "font/woff": "woff",
      "font/ttf": "ttf",
      "font/otf": "otf",
      "application/font-woff": "woff",
      "application/font-woff2": "woff2",
      "text/css": "css",
    };
    const clean = (mime || "").split(";")[0].trim().toLowerCase();
    return map[clean] || fallback;
  }

  /**
   * Mengambil resource eksternal dan mengembalikan Data URL (mode SingleFile HTML)
   * atau menyimpannya ke zipCollector dan mengembalikan path relatif (mode ZIP).
   */
  async #resolveAssetUrl(rawUrl, baseUrl, zipCollector = null, folder = "images", relativePrefix = "assets/") {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.startsWith("#")) return trimmed || null;

    if (trimmed.startsWith("data:")) {
      if (!zipCollector) return trimmed;
      const match = /^data:([^;,]+)?(;base64)?,(.*)$/is.exec(trimmed);
      if (!match) return trimmed;
      const mime = match[1] || "application/octet-stream";
      const isB64 = Boolean(match[2]);
      const payload = match[3] || "";
      const b64 = isB64 ? payload : btoa(unescape(encodeURIComponent(decodeURIComponent(payload))));
      return zipCollector.addBase64(folder, mime, b64, trimmed, relativePrefix);
    }

    let absUrl = trimmed;
    try {
      absUrl = new URL(trimmed, baseUrl).href;
    } catch {
      return null;
    }

    if (zipCollector && zipCollector.urlMap.has(absUrl)) {
      return `${relativePrefix}${zipCollector.urlMap.get(absUrl)}`;
    }

    const dataUrl = await this.#fetchAsDataUrl(absUrl, baseUrl);
    if (!dataUrl) return null;

    if (!zipCollector) return dataUrl;

    const match = /^data:([^;,]+)?;base64,(.*)$/is.exec(dataUrl);
    if (!match) return dataUrl;
    const mime = match[1] || "application/octet-stream";
    const b64 = match[2] || "";
    const targetFolder = mime.startsWith("font/") || /font/i.test(mime) ? "fonts" : folder;
    return zipCollector.addBase64(targetFolder, mime, b64, absUrl, relativePrefix);
  }

  /**
   * Mengambil resource eksternal melalui Parent Actor (bebas CORS)
   * atau langsung di content untuk blob:/data:.
   */
  async #fetchAsDataUrl(rawUrl, baseUrl) {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("#")) {
      return trimmed || null;
    }

    let absUrl = trimmed;
    try {
      absUrl = new URL(trimmed, baseUrl).href;
    } catch {
      return null;
    }

    if (absUrl.startsWith("blob:")) {
      try {
        const resp = await this.contentWindow.fetch(absUrl);
        const blob = await resp.blob();
        return await new Promise(resolve => {
          const reader = new this.contentWindow.FileReader();
          reader.onloadend = () => resolve(reader.result || null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      } catch {
        return null;
      }
    }

    if (!/^https?:\/\//i.test(absUrl)) {
      return null;
    }

    const res = await this.sendQuery("RAZSingleFile:FetchResource", {
      url: absUrl,
    });
    if (res?.ok && res.base64) {
      return `data:${res.contentType || "application/octet-stream"};base64,${res.base64}`;
    }
    return null;
  }

  /**
   * Mengambil teks CSS dari URL eksternal via Parent Actor.
   */
  async #fetchCssText(absUrl) {
    const res = await this.sendQuery("RAZSingleFile:FetchResource", {
      url: absUrl,
    });
    if (!res?.ok || !res.base64) return null;
    try {
      const binary = atob(res.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return {
        text: new TextDecoder("utf-8").decode(bytes),
        finalUrl: res.finalUrl || absUrl,
      };
    } catch {
      return null;
    }
  }

  /**
   * Memicu pemuatan gambar lazy-loaded sebelum capture.
   */
  async #triggerLazyImages(doc, win) {
    const origX = win.scrollX;
    const origY = win.scrollY;

    // Ubah atribut lazy menjadi eager dan isi src dari data-src jika kosong
    const imgs = doc.querySelectorAll("img");
    for (const img of imgs) {
      if (img.getAttribute("loading") === "lazy") {
        img.setAttribute("loading", "eager");
      }
      const lazySrc =
        img.getAttribute("data-src") ||
        img.getAttribute("data-lazy-src") ||
        img.getAttribute("data-original");
      if (lazySrc && (!img.getAttribute("src") || img.getAttribute("src").startsWith("data:image/gif"))) {
        img.setAttribute("src", lazySrc);
      }
    }

    const maxScroll = Math.min(doc.documentElement.scrollHeight || 0, 18000);
    const step = Math.max(win.innerHeight || 700, 500);
    for (let y = 0; y <= maxScroll; y += step) {
      win.scrollTo(0, y);
      await new Promise(r => win.setTimeout(r, 45));
    }
    win.scrollTo(origX, origY);
    await new Promise(r => win.setTimeout(r, 150));
  }

  /**
   * Menjalankan tugas async secara paralel dengan batas concurrency tertentu.
   */
  async #runPool(items, worker) {
    let idx = 0;
    const workers = Array.from(
      { length: Math.min(MAX_CONCURRENT_FETCH, items.length) },
      async () => {
        while (idx < items.length) {
          const currentIdx = idx++;
          await worker(items[currentIdx], currentIdx);
        }
      }
    );
    await Promise.all(workers);
  }

  /**
   * Memproses seluruh url(...) dan @import di dalam teks CSS menjadi Data URL
   * atau path relatif aset (jika zipCollector aktif).
   */
  async #inlineCssUrls(cssText, cssBaseUrl, depth = 0, zipCollector = null, relativePrefix = "assets/") {
    if (!cssText || depth > 4) return cssText;

    let processed = cssText;

    // 1. Proses @import terlebih dahulu secara rekursif
    const importRegex = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi;
    const importMatches = [...processed.matchAll(importRegex)];
    for (const m of importMatches) {
      const rawImportUrl = (m[2] || m[4] || "").trim();
      const mediaQuery = (m[5] || "").trim();
      if (!rawImportUrl || rawImportUrl.startsWith("data:")) continue;
      try {
        const absImportUrl = new URL(rawImportUrl, cssBaseUrl).href;
        const fetched = await this.#fetchCssText(absImportUrl);
        if (fetched?.text) {
          const inlinedSub = await this.#inlineCssUrls(
            fetched.text,
            fetched.finalUrl,
            depth + 1,
            zipCollector,
            relativePrefix
          );
          const wrapped = mediaQuery
            ? `@media ${mediaQuery} {\n${inlinedSub}\n}`
            : inlinedSub;
          processed = processed.replace(m[0], wrapped);
        }
      } catch {
        // Biarkan @import jika gagal resolve
      }
    }

    // 2. Proses seluruh url(...) untuk font, background-image, mask, cursor
    const urlRegex = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
    const uniqueUrls = new Set();
    for (const m of processed.matchAll(urlRegex)) {
      const raw = (m[2] || "").trim();
      if (raw && !raw.startsWith("data:") && !raw.startsWith("#")) {
        uniqueUrls.add(raw);
      }
    }

    const urlMap = new Map();
    await this.#runPool([...uniqueUrls], async raw => {
      const resolved = await this.#resolveAssetUrl(
        raw,
        cssBaseUrl,
        zipCollector,
        "images",
        relativePrefix
      );
      if (resolved) {
        urlMap.set(raw, resolved);
      }
    });

    if (urlMap.size > 0) {
      processed = processed.replace(urlRegex, (full, quote, raw) => {
        const key = (raw || "").trim();
        const replacement = urlMap.get(key);
        return replacement ? `url("${replacement}")` : full;
      });
    }

    return processed;
  }

  /**
   * Menyinkronkan nilai live form & menggambar canvas ke atribut DOM sementara
   * sebelum dokumen di-clone.
   */
  #captureLiveSnapshots(doc) {
    const canvasData = new Map();
    const canvases = doc.querySelectorAll("canvas");
    canvases.forEach((canvas, index) => {
      canvas.setAttribute("data-raz-sf-canvas-id", String(index));
      try {
        canvasData.set(String(index), canvas.toDataURL("image/png"));
      } catch {
        // Canvas tainted tidak bisa diekspor, biarkan kosong
      }
    });

    // Tandai elemen tersembunyi jika opsi removeHidden aktif
    const hiddenSet = new Set();
    return { canvasData, hiddenSet };
  }

  /**
   * Membersihkan atribut sementara setelah clone selesai.
   */
  #cleanupLiveAttributes(doc) {
    doc.querySelectorAll("[data-raz-sf-canvas-id]").forEach(el => {
      el.removeAttribute("data-raz-sf-canvas-id");
    });
  }

  /**
   * Fungsi utama untuk meng-capture dokumen (atau iframe rekursif) menjadi HTML mandiri
   * atau ke dalam struktur aset ZIP jika zipCollector diberikan.
   */
  async #serializeDocument(doc, win, options, isRoot = true, zipCollector = null) {
    const baseUrl = doc.baseURI || win.location.href;

    if (isRoot && options.loadDeferredImages) {
      this.#reportProgress("lazy", 5, 100, "Memuat gambar lazy-load...");
      await this.#triggerLazyImages(doc, win);
    }

    const { canvasData } = this.#captureLiveSnapshots(doc);

    // Clone dokumen secara aman tanpa mengubah halaman asli
    const cloneRoot = doc.documentElement.cloneNode(true);
    this.#cleanupLiveAttributes(doc);

    // Sinkronkan state form (input, textarea, select) ke clone
    const origInputs = doc.querySelectorAll("input, textarea, select");
    const cloneInputs = cloneRoot.querySelectorAll("input, textarea, select");
    for (let i = 0; i < origInputs.length && i < cloneInputs.length; i++) {
      const orig = origInputs[i];
      const cln = cloneInputs[i];
      const tag = orig.tagName.toLowerCase();
      if (tag === "input") {
        const type = (orig.type || "text").toLowerCase();
        if (type === "checkbox" || type === "radio") {
          if (orig.checked) cln.setAttribute("checked", "");
          else cln.removeAttribute("checked");
        } else if (type !== "password") {
          cln.setAttribute("value", orig.value);
        }
      } else if (tag === "textarea") {
        cln.textContent = orig.value;
      } else if (tag === "select") {
        const origOpts = orig.querySelectorAll("option");
        const clnOpts = cln.querySelectorAll("option");
        for (let j = 0; j < origOpts.length && j < clnOpts.length; j++) {
          if (origOpts[j].selected) clnOpts[j].setAttribute("selected", "");
          else clnOpts[j].removeAttribute("selected");
        }
      }
    }

    // Jika mode Selection Only, ganti isi body clone dengan fragmen pilihan user
    if (isRoot && options.selectionOnly) {
      const sel = win.getSelection();
      if (sel && !sel.isCollapsed) {
        const cloneBody = cloneRoot.querySelector("body");
        if (cloneBody) {
          cloneBody.innerHTML = "";
          for (let i = 0; i < sel.rangeCount; i++) {
            const frag = sel.getRangeAt(i).cloneContents();
            cloneBody.appendChild(frag);
          }
        }
      }
    }

    // Hapus UI annotator milik RAZBerry & elemen yang ditandai untuk dihapus
    cloneRoot.querySelector(`#${ANNOTATOR_HOST_ID}`)?.remove();
    cloneRoot.querySelectorAll(`[${REMOVED_ATTR}="true"]`).forEach(el => el.remove());

    // Konversi <canvas> menjadi <img> PNG
    cloneRoot.querySelectorAll("canvas[data-raz-sf-canvas-id]").forEach(canvas => {
      const cid = canvas.getAttribute("data-raz-sf-canvas-id");
      const pngUrl = canvasData.get(cid);
      if (pngUrl) {
        const img = doc.createElement("img");
        if (zipCollector) {
          const b64 = pngUrl.split(",")[1] || "";
          const relPath = zipCollector.addBase64("images", "image/png", b64, `canvas_${cid}`, "assets/");
          img.setAttribute("src", relPath);
        } else {
          img.setAttribute("src", pngUrl);
        }
        if (canvas.className) img.className = canvas.className;
        if (canvas.getAttribute("style")) img.setAttribute("style", canvas.getAttribute("style"));
        img.setAttribute("width", canvas.width);
        img.setAttribute("height", canvas.height);
        canvas.replaceWith(img);
      } else {
        canvas.removeAttribute("data-raz-sf-canvas-id");
      }
    });

    // Hapus elemen tersembunyi jika diminta user
    if (options.removeHidden) {
      const origEls = doc.querySelectorAll("body *");
      const cloneEls = cloneRoot.querySelectorAll("body *");
      for (let i = 0; i < origEls.length && i < cloneEls.length; i++) {
        const style = win.getComputedStyle(origEls[i]);
        if (style.display === "none" || style.visibility === "hidden") {
          cloneEls[i].setAttribute("data-raz-sf-hide", "1");
        }
      }
      cloneRoot.querySelectorAll('[data-raz-sf-hide="1"]').forEach(el => el.remove());
    }

    // Proses Stylesheets (<link rel="stylesheet"> & <style>)
    if (options.inlineStyles !== false) {
      const styleLinks = [...cloneRoot.querySelectorAll('link[rel~="stylesheet"]')];
      const inlineStyles = [...cloneRoot.querySelectorAll("style")];
      const totalCss = styleLinks.length + inlineStyles.length;
      let doneCss = 0;

      if (isRoot) {
        this.#reportProgress("css", 15, 100, `Memproses ${totalCss} stylesheet...`);
      }

      await this.#runPool(styleLinks, async link => {
        const href = link.getAttribute("href");
        if (!href) return;
        try {
          const absUrl = new URL(href, baseUrl).href;
          const fetched = await this.#fetchCssText(absUrl);
          if (fetched?.text != null) {
            const cssPrefix = zipCollector ? "../" : "assets/";
            const inlinedCss = await this.#inlineCssUrls(
              fetched.text,
              fetched.finalUrl,
              0,
              zipCollector,
              cssPrefix
            );
            if (zipCollector) {
              const relCss = zipCollector.addText("css", "css", inlinedCss, absUrl, "assets/");
              link.setAttribute("href", relCss);
            } else {
              const styleEl = doc.createElement("style");
              const media = link.getAttribute("media");
              if (media) styleEl.setAttribute("media", media);
              styleEl.textContent = inlinedCss;
              link.replaceWith(styleEl);
            }
          }
        } catch {
          // Abaikan link CSS yang rusak
        }
        doneCss++;
        if (isRoot && totalCss > 0) {
          this.#reportProgress(
            "css",
            15 + Math.round((doneCss / totalCss) * 25),
            100,
            `Stylesheet ${doneCss}/${totalCss}`
          );
        }
      });

      await this.#runPool(inlineStyles, async styleEl => {
        if (styleEl.textContent) {
          styleEl.textContent = await this.#inlineCssUrls(
            styleEl.textContent,
            baseUrl,
            0,
            zipCollector,
            "assets/"
          );
        }
        doneCss++;
      });
    }

    // Proses inline style="...url(...)..." pada elemen
    const styledEls = [...cloneRoot.querySelectorAll("[style*='url(']")];
    await this.#runPool(styledEls, async el => {
      const styleVal = el.getAttribute("style");
      if (styleVal) {
        el.setAttribute("style", await this.#inlineCssUrls(styleVal, baseUrl, 0, zipCollector, "assets/"));
      }
    });

    // Proses Gambar, Ikon, Poster Video, dan SVG <image>
    if (options.inlineImages !== false) {
      const imgTargets = [];
      cloneRoot.querySelectorAll("img").forEach(el => {
        const src = el.getAttribute("src");
        if (src) imgTargets.push({ el, attr: "src", url: src });
        if (el.hasAttribute("srcset")) {
          el.removeAttribute("srcset"); // Agar offline selalu pakai src Base64
        }
      });
      cloneRoot.querySelectorAll('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach(el => {
        const href = el.getAttribute("href");
        if (href) imgTargets.push({ el, attr: "href", url: href });
      });
      cloneRoot.querySelectorAll("video[poster]").forEach(el => {
        const poster = el.getAttribute("poster");
        if (poster) imgTargets.push({ el, attr: "poster", url: poster });
      });
      cloneRoot.querySelectorAll('input[type="image"][src]').forEach(el => {
        const src = el.getAttribute("src");
        if (src) imgTargets.push({ el, attr: "src", url: src });
      });

      const totalImgs = imgTargets.length;
      let doneImgs = 0;
      if (isRoot) {
        this.#reportProgress("images", 45, 100, `Menyematkan ${totalImgs} gambar...`);
      }

      await this.#runPool(imgTargets, async item => {
        const resolved = await this.#resolveAssetUrl(
          item.url,
          baseUrl,
          zipCollector,
          "images",
          "assets/"
        );
        if (resolved) {
          item.el.setAttribute(item.attr, resolved);
        }
        doneImgs++;
        if (isRoot && totalImgs > 0 && doneImgs % 3 === 0) {
          this.#reportProgress(
            "images",
            45 + Math.round((doneImgs / totalImgs) * 35),
            100,
            `Gambar ${doneImgs}/${totalImgs}`
          );
        }
      });
    }

    // Proses Nested Iframes secara rekursif (same-origin)
    if (options.inlineFrames !== false) {
      const origFrames = doc.querySelectorAll("iframe");
      const cloneFrames = cloneRoot.querySelectorAll("iframe");
      if (isRoot) {
        this.#reportProgress("frames", 82, 100, "Memproses nested iframe...");
      }
      for (let i = 0; i < origFrames.length && i < cloneFrames.length; i++) {
        try {
          const frameDoc = origFrames[i].contentDocument;
          const frameWin = origFrames[i].contentWindow;
          if (frameDoc && frameDoc.documentElement) {
            const frameHtml = await this.#serializeDocument(
              frameDoc,
              frameWin,
              { ...options, loadDeferredImages: false },
              false,
              zipCollector
            );
            if (zipCollector) {
              const relFrame = zipCollector.addText("frames", "html", frameHtml, `frame_${i}`, "assets/");
              cloneFrames[i].setAttribute("src", relFrame);
            } else {
              cloneFrames[i].setAttribute("srcdoc", frameHtml);
              cloneFrames[i].removeAttribute("src");
            }
          }
        } catch {
          // Cross-origin iframe dilewati secara aman
        }
      }
    }

    // Sanitasi Script & Event Handlers (default: strip scripts agar aman offline)
    if (!options.keepScripts) {
      cloneRoot.querySelectorAll("script").forEach(s => s.remove());
      cloneRoot.querySelectorAll("*").forEach(el => {
        for (const attr of [...el.attributes]) {
          if (/^on/i.test(attr.name)) {
            el.removeAttribute(attr.name);
          } else if (
            (attr.name === "href" || attr.name === "src") &&
            /^\s*javascript:/i.test(attr.value)
          ) {
            el.setAttribute(attr.name, "#");
          } else if (attr.name === "integrity" || attr.name === "crossorigin") {
            el.removeAttribute(attr.name);
          }
        }
      });
    }

    // Pastikan meta charset & generator RAZBerry SingleFile ada di <head>
    let head = cloneRoot.querySelector("head");
    if (!head) {
      head = doc.createElement("head");
      cloneRoot.prepend(head);
    }
    if (!head.querySelector("meta[charset]")) {
      const metaCharset = doc.createElement("meta");
      metaCharset.setAttribute("charset", "utf-8");
      head.prepend(metaCharset);
    }
    const metaGen = doc.createElement("meta");
    metaGen.setAttribute("name", "generator");
    metaGen.setAttribute("content", "RAZBerry SingleFile");
    head.appendChild(metaGen);

    // Rakit string HTML final
    let htmlOutput = cloneRoot.outerHTML;
    if (options.compressHtml) {
      htmlOutput = htmlOutput.replace(/>\s+</g, "><").replace(/\s{2,}/g, " ");
    }

    const doctype = doc.doctype
      ? `<!DOCTYPE ${doc.doctype.name}${
          doc.doctype.publicId ? ` PUBLIC "${doc.doctype.publicId}"` : ""
        }${doc.doctype.systemId ? ` "${doc.doctype.systemId}"` : ""}>\n`
      : "<!DOCTYPE html>\n";

    const savedAt = new Date().toISOString();
    const banner = isRoot
      ? `<!--\n Page saved with RAZBerry SingleFile\n url: ${win.location.href}\n saved date: ${savedAt}\n-->\n`
      : "";

    return `${doctype}${banner}${htmlOutput}`;
  }

  /**
   * Membuat kolektor aset untuk mode Save to ZIP.
   */
  #createZipCollector() {
    const assets = [];
    const urlMap = new Map();
    let counter = 0;

    const register = (folder, ext, sourceKey, payloadObj, relativePrefix) => {
      if (sourceKey && urlMap.has(sourceKey)) {
        return `${relativePrefix}${urlMap.get(sourceKey)}`;
      }
      counter += 1;
      const internalPath = `${folder}/asset_${counter}.${ext}`;
      const zipPath = `assets/${internalPath}`;
      if (sourceKey) urlMap.set(sourceKey, internalPath);
      assets.push({ zipPath, ...payloadObj });
      return `${relativePrefix}${internalPath}`;
    };

    return {
      assets,
      urlMap,
      addBase64: (folder, mime, base64, sourceKey, relativePrefix = "assets/") => {
        const ext = this.#extFromMime(mime, "bin");
        return register(folder, ext, sourceKey, { base64 }, relativePrefix);
      },
      addText: (folder, ext, text, sourceKey, relativePrefix = "assets/") => {
        return register(folder, ext, sourceKey, { text }, relativePrefix);
      },
    };
  }

  async #capturePage(options) {
    const doc = this.document;
    const win = this.contentWindow;
    if (!doc || !win) {
      return { ok: false, error: "Dokumen tidak tersedia" };
    }

    try {
      const startTime = Date.now();
      const saveAsZip = Boolean(options.saveAsZip);
      const zipCollector = saveAsZip ? this.#createZipCollector() : null;

      const html = await this.#serializeDocument(
        doc,
        win,
        options,
        true,
        zipCollector
      );
      this.#reportProgress(
        "done",
        95,
        100,
        saveAsZip ? "Mengemas ke dalam file ZIP..." : "Menyimpan file HTML..."
      );

      const now = new Date();
      const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
      const suggestedName = `${doc.title || win.location.hostname || "razberry-page"}_${stamp}`;

      const saveRes = saveAsZip
        ? await this.sendQuery("RAZSingleFile:SaveToZip", {
            html,
            assets: zipCollector.assets,
            manifest: {
              generator: "RAZBerry SingleFile ZIP Archiver",
              url: win.location.href,
              title: doc.title || "",
              savedAt: now.toISOString(),
              assetCount: zipCollector.assets.length,
            },
            suggestedName,
            quickSave: Boolean(options.quickSave),
          })
        : await this.sendQuery("RAZSingleFile:SaveToFile", {
            html,
            suggestedName,
            quickSave: Boolean(options.quickSave),
          });

      await this.sendQuery("RAZSingleFile:ClearCache", {});

      if (!saveRes?.ok) {
        return saveRes;
      }

      return {
        ok: true,
        filePath: saveRes.filePath,
        fileName: saveRes.fileName,
        byteLength: saveRes.byteLength,
        assetCount: saveRes.assetCount ?? 0,
        elapsedMs: Date.now() - startTime,
      };
    } catch (err) {
      return { ok: false, error: err?.message || "Gagal memproses halaman" };
    }
  }

  /**
   * Mengaktifkan mode anotasi interaktif langsung di halaman web
   * (Highlight teks, Hapus elemen pengganggu, Tambah Sticky Note).
   */
  #startAnnotationMode() {
    const doc = this.document;
    if (!doc || !doc.body) return { ok: false };
    if (doc.getElementById(ANNOTATOR_HOST_ID)) return { ok: true };

    const host = doc.createElement("div");
    host.id = ANNOTATOR_HOST_ID;
    host.style.cssText =
      "position:fixed;bottom:20px;right:20px;z-index:2147483647;font-family:system-ui,-apple-system,sans-serif;";
    const shadow = host.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        .bar {
          display: flex; align-items: center; gap: 8px;
          background: #120305; color: #ffffff;
          border: 1px solid #C72C48; border-radius: 12px;
          padding: 10px 14px; box-shadow: 0 12px 32px rgba(0,0,0,0.6);
        }
        .brand {
          font-weight: 700; font-size: 12px; color: #FF4081;
          margin-right: 4px; letter-spacing: 0.4px;
        }
        button {
          background: #26080F; color: #fff; border: 1px solid #591425;
          border-radius: 8px; padding: 6px 10px; font-size: 12px;
          cursor: pointer; transition: all 0.15s ease;
        }
        button:hover { border-color: #FF4081; background: #3b0d18; }
        button.active { background: #C72C48; border-color: #FF4081; font-weight: 600; }
        button.save { background: #C72C48; border-color: #FF4081; font-weight: 700; }
        button.save:hover { background: #D81B60; }
      </style>
      <div class="bar">
        <span class="brand">RAZ Annotate</span>
        <button id="btn-highlight" title="Sorot teks yang dipilih">Highlight</button>
        <button id="btn-erase" title="Klik elemen di halaman untuk menghapusnya">Hapus Elemen</button>
        <button id="btn-undo" title="Kembalikan elemen terakhir yang dihapus">Undo</button>
        <button id="btn-note" title="Tambahkan catatan tempel">Catatan</button>
        <button id="btn-save" class="save">Simpan SingleFile</button>
        <button id="btn-cancel">Batal</button>
      </div>
    `;

    doc.documentElement.appendChild(host);

    const removedStack = [];
    let eraseMode = false;
    let hoveredEl = null;
    let prevOutline = "";

    const btnErase = shadow.getElementById("btn-erase");

    const onMouseOver = e => {
      if (!eraseMode) return;
      const target = e.target;
      if (!target || target === host || target === doc.body || target === doc.documentElement) return;
      if (hoveredEl && hoveredEl !== target) {
        hoveredEl.style.outline = prevOutline;
      }
      hoveredEl = target;
      prevOutline = target.style.outline;
      target.style.outline = "2px dashed #FF4081";
    };

    const onClick = e => {
      if (!eraseMode) return;
      const target = e.target;
      if (!target || target === host || host.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
      target.style.outline = prevOutline;
      target.setAttribute(REMOVED_ATTR, "true");
      target.dataset.razSfPrevDisplay = target.style.display;
      target.style.display = "none";
      removedStack.push(target);
      hoveredEl = null;
    };

    doc.addEventListener("mouseover", onMouseOver, true);
    doc.addEventListener("click", onClick, true);

    shadow.getElementById("btn-highlight").addEventListener("click", () => {
      const sel = this.contentWindow.getSelection();
      if (!sel || sel.isCollapsed) return;
      try {
        const range = sel.getRangeAt(0);
        const mark = doc.createElement("mark");
        mark.style.cssText =
          "background:#FF4081;color:#ffffff;padding:1px 3px;border-radius:3px;";
        range.surroundContents(mark);
        sel.removeAllRanges();
      } catch {
        // Jika seleksi melintasi banyak node kompleks, bungkus per teks atau abaikan
      }
    });

    btnErase.addEventListener("click", () => {
      eraseMode = !eraseMode;
      btnErase.classList.toggle("active", eraseMode);
      if (!eraseMode && hoveredEl) {
        hoveredEl.style.outline = prevOutline;
        hoveredEl = null;
      }
    });

    shadow.getElementById("btn-undo").addEventListener("click", () => {
      const last = removedStack.pop();
      if (last) {
        last.removeAttribute(REMOVED_ATTR);
        last.style.display = last.dataset.razSfPrevDisplay || "";
      }
    });

    shadow.getElementById("btn-note").addEventListener("click", () => {
      const note = doc.createElement("div");
      note.setAttribute("contenteditable", "true");
      note.style.cssText =
        "position:fixed;top:80px;right:24px;width:220px;min-height:90px;padding:10px 12px;" +
        "background:#26080F;color:#fff;border:2px solid #FF4081;border-radius:10px;" +
        "font-family:system-ui,sans-serif;font-size:13px;z-index:2147483646;box-shadow:0 8px 24px rgba(0,0,0,0.45);";
      note.textContent = "Catatan RAZBerry (klik untuk edit)...";
      doc.body.appendChild(note);
    });

    shadow.getElementById("btn-save").addEventListener("click", () => {
      this.#stopAnnotationMode(false);
      this.sendAsyncMessage("RAZSingleFile:AnnotationAction", { action: "save" });
    });

    shadow.getElementById("btn-cancel").addEventListener("click", () => {
      this.#stopAnnotationMode(true);
      this.sendAsyncMessage("RAZSingleFile:AnnotationAction", { action: "cancel" });
    });

    this.#annotatorState = {
      host,
      onMouseOver,
      onClick,
      removedStack,
      getHovered: () => hoveredEl,
      getPrevOutline: () => prevOutline,
    };
    return { ok: true };
  }

  #stopAnnotationMode(restoreRemoved = true) {
    const doc = this.document;
    const state = this.#annotatorState;
    if (!state) return { ok: true };

    doc.removeEventListener("mouseover", state.onMouseOver, true);
    doc.removeEventListener("click", state.onClick, true);
    const hovered = state.getHovered();
    if (hovered) {
      hovered.style.outline = state.getPrevOutline();
    }
    if (restoreRemoved) {
      for (const el of state.removedStack) {
        el.removeAttribute(REMOVED_ATTR);
        el.style.display = el.dataset.razSfPrevDisplay || "";
      }
    }
    state.host?.remove();
    this.#annotatorState = null;
    return { ok: true };
  }
}
