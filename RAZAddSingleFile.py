"""
==============================================================================
Metadata & Header File
Proyek        : RAZBerry Browser
File          : RAZAddSingleFile.py
Dibuat Pada   : 2026-11-30
Author        : RAZ Creative Studio
Deskripsi     : Skrip otomatisasi injeksi fitur RAZBerry SingleFile ke dalam
                dist/RAZBerry/browser/omni.ja:
                1. Backup otomatis browser/omni.ja ke folder backup/
                2. Injeksi RAZSingleFileParent.sys.mjs, RAZSingleFileChild.sys.mjs,
                   RAZSingleFile.mjs, dan RAZSingleFile.css
                3. Registrasi JSWindowActor RAZSingleFile di ZenActorsManager.sys.mjs
                4. Registrasi script di ZenPreloadedScripts.js
                5. Integrasi UI (Page Action URL bar, Context Menu, CSS) di browser.xhtml
==============================================================================
"""

import os
import shutil
import zipfile

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DIST_DIR = os.path.join(BASE_DIR, "dist", "RAZBerry")
OMNI_PATH = os.path.join(DIST_DIR, "browser", "omni.ja")
BACKUP_DIR = os.path.join(BASE_DIR, "backup")
SRC_DIR = os.path.join(BASE_DIR, "razberry", "src", "zen", "singlefile")

FILES_TO_INJECT = {
    "actors/RAZSingleFileParent.sys.mjs": os.path.join(SRC_DIR, "RAZSingleFileParent.sys.mjs"),
    "actors/RAZSingleFileChild.sys.mjs": os.path.join(SRC_DIR, "RAZSingleFileChild.sys.mjs"),
    "chrome/browser/content/browser/zen-components/RAZSingleFile.mjs": os.path.join(SRC_DIR, "RAZSingleFile.mjs"),
    "chrome/browser/content/browser/zen-styles/RAZSingleFile.css": os.path.join(SRC_DIR, "RAZSingleFile.css"),
}


def patch_actors_manager(content: str) -> str:
    if "RAZSingleFile:" in content:
        return content
    anchor = "let JSWINDOWACTORS = {"
    insertion = """let JSWINDOWACTORS = {
  RAZSingleFile: {
    parent: {
      esModuleURI: "resource:///actors/RAZSingleFileParent.sys.mjs",
    },
    child: {
      esModuleURI: "resource:///actors/RAZSingleFileChild.sys.mjs",
    },
    allFrames: true,
    matches: ["<all_urls>"],
  },"""
    if anchor not in content:
        raise RuntimeError("Anchor JSWINDOWACTORS tidak ditemukan di ZenActorsManager.sys.mjs")
    return content.replace(anchor, insertion, 1)


def patch_preloaded_scripts(content: str) -> str:
    target_line = 'ChromeUtils.importESModule("chrome://browser/content/zen-components/RAZSingleFile.mjs", { global: "current" });'
    if target_line in content:
        return content
    anchor = 'ChromeUtils.importESModule("chrome://browser/content/ZenUIManager.mjs", { global: "current" });'
    if anchor not in content:
        raise RuntimeError("Anchor ZenUIManager.mjs tidak ditemukan di ZenPreloadedScripts.js")
    return content.replace(anchor, f"{anchor}\n  {target_line}", 1)


def patch_browser_xhtml(content: str) -> str:
    # 1. Inject stylesheet
    css_link = '<link rel="stylesheet" type="text/css" href="chrome://browser/content/zen-styles/RAZSingleFile.css" />'
    if "RAZSingleFile.css" not in content:
        css_anchor = '<link rel="stylesheet" type="text/css" href="chrome://browser/content/zen-styles/zen-download-box-animation.css" />'
        if css_anchor not in content:
            raise RuntimeError("Anchor CSS tidak ditemukan di browser.xhtml")
        content = content.replace(css_anchor, f"{css_anchor}\n{css_link}", 1)

    # 2. Inject URL bar page-action button
    if "raz-singlefile-page-action" not in content:
        pa_anchor = '<hbox id="page-action-buttons" context="pageActionContextMenu" align="center" urlbar-slot="page-actions">'
        if pa_anchor not in content:
            raise RuntimeError("Anchor page-action-buttons tidak ditemukan di browser.xhtml")
        pa_btn = (
            '            <hbox id="raz-singlefile-page-action"\n'
            '                  class="urlbar-page-action"\n'
            '                  role="button"\n'
            '                  tooltiptext="Simpan Halaman sebagai SingleFile (Ctrl+Shift+Y)">\n'
            '              <image class="urlbar-icon"/>\n'
            '            </hbox>'
        )
        content = content.replace(pa_anchor, f"{pa_anchor}\n{pa_btn}", 1)

    # 3. Inject context menu items
    if "raz-context-singlefile-save" not in content:
        ctx_anchor = '<menuitem id="context-savepage"\n                data-l10n-id="main-context-menu-page-save"\n                />'
        if ctx_anchor not in content:
            raise RuntimeError("Anchor context-savepage tidak ditemukan di browser.xhtml")
        ctx_items = (
            '      <menuseparator id="raz-singlefile-separator"/>\n'
            '      <menuitem id="raz-context-singlefile-save"\n'
            '                label="Simpan Halaman sebagai SingleFile"/>\n'
            '      <menuitem id="raz-context-singlefile-selection"\n'
            '                label="Simpan Teks Terpilih (SingleFile)"\n'
            '                hidden="true"/>\n'
            '      <menuitem id="raz-context-singlefile-annotate"\n'
            '                label="Anotasi &amp; Simpan SingleFile"/>'
        )
        content = content.replace(ctx_anchor, f"{ctx_anchor}\n{ctx_items}", 1)

    return content


def main():
    if not os.path.exists(OMNI_PATH):
        raise FileNotFoundError(f"omni.ja tidak ditemukan di {OMNI_PATH}")

    os.makedirs(BACKUP_DIR, exist_ok=True)
    backup_path = os.path.join(BACKUP_DIR, "omni.ja.pre-singlefile")
    if not os.path.exists(backup_path):
        shutil.copy2(OMNI_PATH, backup_path)
        print(f"[RAZ] Backup omni.ja diamankan: {backup_path}")

    # Baca file sumber SingleFile
    injected_bytes = {}
    for zip_entry, src_file in FILES_TO_INJECT.items():
        if not os.path.exists(src_file):
            raise FileNotFoundError(f"File sumber tidak ditemukan: {src_file}")
        with open(src_file, "rb") as f:
            injected_bytes[zip_entry] = f.read()

    tmp_omni = OMNI_PATH + ".tmp"
    replaced_entries = set(injected_bytes.keys())
    modified_targets = {
        "modules/ZenActorsManager.sys.mjs": patch_actors_manager,
        "chrome/browser/content/browser/ZenPreloadedScripts.js": patch_preloaded_scripts,
        "chrome/browser/content/browser/browser.xhtml": patch_browser_xhtml,
    }
    replaced_entries.update(modified_targets.keys())

    with zipfile.ZipFile(OMNI_PATH, "r") as zin, zipfile.ZipFile(
        tmp_omni, "w", compression=zipfile.ZIP_DEFLATED
    ) as zout:
        for item in zin.infolist():
            if item.filename in replaced_entries:
                data = zin.read(item.filename)
                if item.filename in modified_targets:
                    text = data.decode("utf-8")
                    patched_text = modified_targets[item.filename](text)
                    zout.writestr(item, patched_text.encode("utf-8"))
                    print(f"[RAZ] Patched: {item.filename}")
                continue
            zout.writestr(item, zin.read(item.filename))

        for zip_entry, raw_bytes in injected_bytes.items():
            zout.writestr(zip_entry, raw_bytes)
            print(f"[RAZ] Injected: {zip_entry}")

    shutil.move(tmp_omni, OMNI_PATH)
    print("[RAZ] Integrasi RAZBerry SingleFile ke browser/omni.ja selesai sukses!")


if __name__ == "__main__":
    main()
