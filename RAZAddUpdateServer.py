"""
==============================================================================
Metadata & Header File
Proyek        : RAZBerry Browser
File          : RAZAddUpdateServer.py
Dibuat Pada   : 2026-12-01
Author        : RAZ Creative Studio
Deskripsi     : Skrip otomatisasi injeksi fitur RAZBerry GitHub Update Server
                (RAZUpdateManager) ke dalam dist/RAZBerry/browser/omni.ja
                dan konfigurasi preferensi default razberry-prefs.js.
==============================================================================
"""

import json
import os
import shutil
import zipfile

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DIST_DIR = os.path.join(BASE_DIR, "dist", "RAZBerry")
OMNI_PATH = os.path.join(DIST_DIR, "browser", "omni.ja")
BACKUP_DIR = os.path.join(BASE_DIR, "backup")
SRC_DIR = os.path.join(BASE_DIR, "razberry", "src", "zen", "updates")
MANIFEST_PATH = os.path.join(BASE_DIR, "updates", "windows-x64.json")

FILES_TO_INJECT = {
    "chrome/browser/content/browser/zen-components/RAZUpdateManager.mjs": os.path.join(
        SRC_DIR, "RAZUpdateManager.mjs"
    ),
    "chrome/browser/content/browser/zen-styles/RAZUpdateManager.css": os.path.join(
        SRC_DIR, "RAZUpdateManager.css"
    ),
}

PREF_PATHS = [
    os.path.join(DIST_DIR, "defaults", "pref", "razberry-prefs.js"),
    os.path.join(DIST_DIR, "browser", "defaults", "preferences", "razberry-prefs.js"),
]


def patch_preloaded_scripts(content: str) -> str:
    target = 'ChromeUtils.importESModule("chrome://browser/content/zen-components/RAZUpdateManager.mjs", { global: "current" });'
    if target in content:
        return content
    anchor = 'ChromeUtils.importESModule("chrome://browser/content/ZenUIManager.mjs", { global: "current" });'
    if anchor not in content:
        raise RuntimeError("Anchor ZenUIManager.mjs tidak ditemukan di ZenPreloadedScripts.js")
    return content.replace(anchor, f"{anchor}\n  {target}", 1)


def patch_browser_xhtml(content: str) -> str:
    if "RAZUpdateManager.css" not in content:
        css_anchor = '<link rel="stylesheet" type="text/css" href="chrome://browser/content/zen-styles/zen-download-box-animation.css" />'
        css_link = '<link rel="stylesheet" type="text/css" href="chrome://browser/content/zen-styles/RAZUpdateManager.css" />'
        if css_anchor in content:
            content = content.replace(css_anchor, f"{css_anchor}\n{css_link}", 1)

    if "raz-check-updates" not in content:
        help_anchor = 'id="menu_openHelp"'
        idx = content.find(help_anchor)
        if idx != -1:
            end_tag = content.find("/>", idx)
            if end_tag != -1:
                insert_pos = end_tag + 2
                menu_item = '\n                <menuitem id="raz-check-updates" label="Cek Update RAZBerry..."/>'
                content = content[:insert_pos] + menu_item + content[insert_pos:]
    return content


def update_prefs(current_tag: str):
    for pref_path in PREF_PATHS:
        if not os.path.exists(pref_path):
            continue
        with open(pref_path, "r", encoding="utf-8") as f:
            content = f.read()
        if "razberry.update.current-tag" not in content:
            block = (
                f'\n// RAZBerry GitHub Update Server\n'
                f'pref("razberry.update.enabled", true);\n'
                f'pref("razberry.update.current-tag", "{current_tag}");\n'
            )
            content = content.rstrip() + "\n" + block
            with open(pref_path, "w", encoding="utf-8") as f:
                f.write(content)
            print(f"[RAZ] Preferensi Update Server diperbarui: {pref_path}")


def patch_about_dialog_js(content: str) -> str:
    if "gRAZUpdateManager" in content:
        return content
    anchor = '  if (AppConstants.IS_ESR) {'
    insertion = """  if (!AppConstants.MOZ_UPDATER) {
    const deck = document.getElementById("updateDeck");
    if (deck) deck.selectedIndex = 0;
    const btn = document.getElementById("checkForUpdatesButton");
    if (btn) {
      btn.addEventListener("command", () => {
        const win = Services.wm.getMostRecentWindow("navigator:browser");
        if (win?.gRAZUpdateManager) {
          window.close();
          win.gRAZUpdateManager.checkNow({ manual: true });
        }
      });
    }
  }

  if (AppConstants.IS_ESR) {"""
    if anchor not in content:
        return content
    return content.replace(anchor, insertion, 1)


def patch_about_dialog_ftl(content: str) -> str:
    return content.replace("{ $channel }", "RAZBerry GitHub").replace("{$channel}", "RAZBerry GitHub")


def main():
    if not os.path.exists(OMNI_PATH):
        raise FileNotFoundError(f"omni.ja tidak ditemukan di {OMNI_PATH}")

    current_tag = "v1.19.8b-raz4"
    if os.path.exists(MANIFEST_PATH):
        with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
            current_tag = json.load(f).get("tag", current_tag)

    os.makedirs(BACKUP_DIR, exist_ok=True)
    backup_path = os.path.join(BACKUP_DIR, "omni.ja.pre-updateserver")
    if not os.path.exists(backup_path):
        shutil.copy2(OMNI_PATH, backup_path)

    injected_bytes = {}
    for zip_entry, src_file in FILES_TO_INJECT.items():
        with open(src_file, "rb") as f:
            injected_bytes[zip_entry] = f.read()

    tmp_omni = OMNI_PATH + ".tmp"
    modified_targets = {
        "chrome/browser/content/browser/ZenPreloadedScripts.js": patch_preloaded_scripts,
        "chrome/browser/content/browser/browser.xhtml": patch_browser_xhtml,
        "chrome/browser/content/browser/aboutDialog.js": patch_about_dialog_js,
    }
    replaced = set(injected_bytes.keys()) | set(modified_targets.keys())

    with zipfile.ZipFile(OMNI_PATH, "r") as zin, zipfile.ZipFile(
        tmp_omni, "w", compression=zipfile.ZIP_DEFLATED
    ) as zout:
        for item in zin.infolist():
            if item.filename in replaced:
                if item.filename in modified_targets:
                    text = zin.read(item.filename).decode("utf-8")
                    patched = modified_targets[item.filename](text)
                    zout.writestr(item, patched.encode("utf-8"))
                    print(f"[RAZ] Patched: {item.filename}")
                continue
            if item.filename.endswith("/browser/aboutDialog.ftl"):
                text = zin.read(item.filename).decode("utf-8", "ignore")
                patched = patch_about_dialog_ftl(text)
                zout.writestr(item, patched.encode("utf-8"))
                continue
            zout.writestr(item, zin.read(item.filename))

        for zip_entry, raw_bytes in injected_bytes.items():
            zout.writestr(zip_entry, raw_bytes)
            print(f"[RAZ] Injected: {zip_entry}")

    shutil.move(tmp_omni, OMNI_PATH)
    update_prefs(current_tag)

    local_app_data = os.environ.get("LOCALAPPDATA", "")
    if local_app_data:
        for profile_root in ("razberry", "zen"):
            root_path = os.path.join(local_app_data, profile_root)
            if not os.path.exists(root_path):
                continue
            for cur, dirs, _ in os.walk(root_path):
                for d in list(dirs):
                    if d.lower() == "startupcache":
                        shutil.rmtree(os.path.join(cur, d), ignore_errors=True)

    print("[RAZ] Integrasi RAZBerry GitHub Update Server selesai sukses!")


if __name__ == "__main__":
    main()
