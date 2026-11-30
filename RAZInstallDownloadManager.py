"""
==============================================================================
Metadata & Header File
Proyek        : RAZBerry Browser
File          : RAZInstallDownloadManager.py
Dibuat Pada   : 2026-11-30
Author        : RAZ Creative Studio
Deskripsi     : Skrip otomatisasi pemasangan ekstensi RAZ Download Manager
                (integration@razdownloadmanager.com) ke dalam distribusi
                RAZBerry Browser:
                1. Menyalin file .xpi ke distribution/extensions/
                2. Mengatur ExtensionSettings pada distribution/policies.json
                3. Memastikan preferensi xpinstall.signatures.required = false
==============================================================================
"""

import json
import os
import shutil

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DIST_DIR = os.path.join(BASE_DIR, "dist", "RAZBerry")
EXT_ID = "integration@razdownloadmanager.com"
SRC_XPI = os.path.join(BASE_DIR, "razberry", "configs", "extensions", f"{EXT_ID}.xpi")
DIST_EXT_DIR = os.path.join(DIST_DIR, "distribution", "extensions")
POLICIES_PATH = os.path.join(DIST_DIR, "distribution", "policies.json")
PREF_PATHS = [
    os.path.join(DIST_DIR, "defaults", "pref", "razberry-prefs.js"),
    os.path.join(DIST_DIR, "browser", "defaults", "preferences", "razberry-prefs.js"),
]


def install_xpi():
    if not os.path.exists(SRC_XPI):
        raise FileNotFoundError(f"XPI tidak ditemukan di {SRC_XPI}")
    os.makedirs(DIST_EXT_DIR, exist_ok=True)
    dest_xpi = os.path.join(DIST_EXT_DIR, f"{EXT_ID}.xpi")
    shutil.copy2(SRC_XPI, dest_xpi)
    print(f"[RAZ] Ekstensi RAZ Download Manager terpasang: {dest_xpi}")


def update_policies():
    os.makedirs(os.path.dirname(POLICIES_PATH), exist_ok=True)
    data = {"policies": {}}
    if os.path.exists(POLICIES_PATH):
        with open(POLICIES_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
    policies = data.setdefault("policies", {})
    ext_settings = policies.setdefault("ExtensionSettings", {})
    ext_settings[EXT_ID] = {
        "installation_mode": "normal_installed",
        "default_area": "navbar",
    }
    with open(POLICIES_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    print(f"[RAZ] policies.json diperbarui untuk {EXT_ID}")


def update_prefs():
    pref_line = 'pref("xpinstall.signatures.required", false);'
    for pref_path in PREF_PATHS:
        if not os.path.exists(pref_path):
            continue
        with open(pref_path, "r", encoding="utf-8") as f:
            content = f.read()
        if "xpinstall.signatures.required" not in content:
            content = (
                content.rstrip()
                + "\n\n// Izinkan ekstensi resmi RAZ Creative Studio tanpa warning tanda tangan Mozilla\n"
                + pref_line
                + "\n"
            )
            with open(pref_path, "w", encoding="utf-8") as f:
                f.write(content)
            print(f"[RAZ] Preferensi signature diperbarui: {pref_path}")


def main():
    install_xpi()
    update_policies()
    update_prefs()
    print("[RAZ] Pemasangan RAZ Download Manager Extension selesai!")


if __name__ == "__main__":
    main()
