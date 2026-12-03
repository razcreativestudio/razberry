# ==============================================================================
# RAZUploadReleaseAssets.py
# Mengunggah binary installer RAZBerry (razberry.installer.exe, RAZBerrySetup.exe,
# Uninstall RAZBerry.exe) ke GitHub Releases (razcreativestudio/razberry).
# Menggunakan kredensial Git lokal tanpa menyimpan token di dalam kode.
# Author: RAZ Creative Studio
# Timestamp: 2026-12-01
# ==============================================================================

import hashlib
import json
import os
import subprocess
import urllib.error
import urllib.parse
import urllib.request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
REPO = "razcreativestudio/razberry"
TAG_NAME = "v1.19.8b-raz5"
RELEASE_NAME = "RAZBerry Browser 1.19.8b-raz5 (Windows Installer)"


def get_github_token():
    p = subprocess.run(
        ["git", "credential", "fill"],
        input="protocol=https\nhost=github.com\nusername=razcreativestudio\n\n",
        text=True,
        capture_output=True,
    )
    for line in p.stdout.splitlines():
        if line.startswith("password="):
            return line.split("=", 1)[1].strip()
    raise RuntimeError("Token GitHub tidak ditemukan di git credential helper.")


def api_request(url, token, method="GET", data=None, content_type="application/json"):
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "RAZBerry-Release-Uploader",
    }
    if content_type:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=300) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_release(token):
    try:
        _, rel = api_request(f"https://api.github.com/repos/{REPO}/releases/tags/{TAG_NAME}", token)
        print(f"[RAZ-RELEASE] Release {TAG_NAME} sudah ada (ID: {rel['id']}).")
        return rel
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise

    payload = json.dumps({
        "tag_name": TAG_NAME,
        "target_commitish": "main",
        "name": RELEASE_NAME,
        "prerelease": False,
        "draft": False,
        "body": (
            "## RAZBerry Browser `1.19.8b-raz5`\n"
            "**Designed by RAZ Creative Studio** — [razberry.it-raz.com](https://razberry.it-raz.com/)\n\n"
            "### ✨ Fitur Baru di Rilis Ini\n"
            "- **GitHub Update Server (`RAZUpdateManager`)**: Deteksi otomatis pembaruan RAZBerry langsung dari GitHub (`updates/windows-x64.json` & Releases API), cek manual lewat **Help → Cek Update RAZBerry...**, lengkap dengan progress download, verifikasi SHA-256, dan peluncuran installer 1-klik.\n"
            "- **RAZBerry SingleFile (`Ctrl+Shift+Y` & Submenu Klik Kanan `SingleFile >`)**: `Save page with SingleFile` (.html), `Save page & assets as ZIP (.zip)`, `Annotate and save`, `Save selection`, `Save selected/unpinned/all tabs`, `Auto-save >`, `Batch save URLs...`, & `View pending saves...`.\n"
            "- **RAZ Download Manager Extension `v1.0.1`** (`integration@razdownloadmanager.com`): Terpasang otomatis. Direkomendasikan menginstal aplikasi desktop [RAZ Download Manager](https://github.com/razcreativestudio/razdownloadmanager/releases/latest) ([`RAZDownloadManager-1.0.1-setup.exe`](https://github.com/razcreativestudio/razdownloadmanager/releases/download/v1.0.1/RAZDownloadManager-1.0.1-setup.exe)) sebagai **Download Manager Bawaan**.\n"
            "- Installer tunggal `RAZBerrySetup.exe` (sudah termasuk `Uninstall RAZBerry.exe` otomatis saat instalasi).\n"
        ),
    }).encode("utf-8")
    _, rel = api_request(f"https://api.github.com/repos/{REPO}/releases", token, method="POST", data=payload)
    print(f"[RAZ-RELEASE] Release {TAG_NAME} berhasil dibuat (ID: {rel['id']}).")
    return rel


def upload_asset(rel, token, local_path, asset_name):
    if not os.path.exists(local_path):
        print(f"[RAZ-RELEASE] File tidak ditemukan, lewati: {local_path}")
        return

    # Hapus asset lama dengan nama sama jika sudah ada
    for existing in rel.get("assets", []):
        if existing["name"] == asset_name:
            api_request(
                f"https://api.github.com/repos/{REPO}/releases/assets/{existing['id']}",
                token,
                method="DELETE",
            )
            print(f"[RAZ-RELEASE] Asset lama {asset_name} dihapus.")

    upload_base = rel["upload_url"].split("{")[0]
    upload_url = f"{upload_base}?name={urllib.parse.quote(asset_name)}"

    with open(local_path, "rb") as f:
        binary_data = f.read()

    print(f"[RAZ-RELEASE] Mengunggah {asset_name} ({len(binary_data) / (1024*1024):.2f} MB)...")
    status, asset = api_request(
        upload_url,
        token,
        method="POST",
        data=binary_data,
        content_type="application/octet-stream",
    )
    print(f"[RAZ-RELEASE] Sukses ({status}): {asset['browser_download_url']}")


def main():
    token = get_github_token()
    rel = ensure_release(token)

    files = [
        (os.path.join(BASE_DIR, "dist", "RAZBerrySetup.exe"), "RAZBerrySetup.exe"),
    ]

    # Daftar file delta untuk update inkremental (hanya file yang berubah yang diunduh client)
    delta_specs = [
        ("browser/omni.ja", os.path.join(BASE_DIR, "dist", "RAZBerry", "browser", "omni.ja"), "browser-omni.ja"),
        ("omni.ja", os.path.join(BASE_DIR, "dist", "RAZBerry", "omni.ja"), "core-omni.ja"),
        ("defaults/pref/razberry-prefs.js", os.path.join(BASE_DIR, "dist", "RAZBerry", "defaults", "pref", "razberry-prefs.js"), "razberry-prefs.js"),
        ("browser/defaults/preferences/razberry-prefs.js", os.path.join(BASE_DIR, "dist", "RAZBerry", "browser", "defaults", "preferences", "razberry-prefs.js"), "browser-razberry-prefs.js"),
        ("distribution/policies.json", os.path.join(BASE_DIR, "dist", "RAZBerry", "distribution", "policies.json"), "policies.json"),
        ("distribution/extensions/integration@razdownloadmanager.com.xpi", os.path.join(BASE_DIR, "dist", "RAZBerry", "distribution", "extensions", "integration@razdownloadmanager.com.xpi"), "integration-razdownloadmanager.xpi"),
    ]

    delta_manifest = []
    for rel_path, local_delta_path, asset_name in delta_specs:
        if os.path.exists(local_delta_path):
            d_hash = sha256_file(local_delta_path)
            d_size = os.path.getsize(local_delta_path)
            upload_asset(rel, token, local_delta_path, asset_name)
            delta_manifest.append({
                "path": rel_path,
                "url": f"https://github.com/{REPO}/releases/download/{TAG_NAME}/{asset_name}",
                "sha256": d_hash,
                "sizeBytes": d_size,
            })

    update_type = os.environ.get("RAZ_UPDATE_TYPE", "incremental")

    for local_path, asset_name in files:
        if os.path.exists(local_path):
            digest = sha256_file(local_path)
            size_bytes = os.path.getsize(local_path)
            print(f"[RAZ-RELEASE] SHA-256 {asset_name}: {digest}")
            upload_asset(rel, token, local_path, asset_name)

            # Perbarui manifest Update Server (GitHub + razberry-www)
            manifest = {
                "app": "RAZBerry",
                "channel": "release",
                "platform": "windows-x64",
                "version": TAG_NAME.lstrip("v"),
                "baseVersion": TAG_NAME.lstrip("v").split("-")[0],
                "tag": TAG_NAME,
                "updateType": update_type,
                "releaseDate": rel.get("published_at") or "",
                "downloadUrl": f"https://github.com/{REPO}/releases/download/{TAG_NAME}/{asset_name}",
                "sha256": digest,
                "sizeBytes": size_bytes,
                "deltaFiles": delta_manifest,
                "notesUrl": f"https://github.com/{REPO}/releases/tag/{TAG_NAME}",
                "notes": rel.get("body") or RELEASE_NAME,
            }
            for rel_dir in ("updates", os.path.join("razberry-www", "public", "updates")):
                out_dir = os.path.join(BASE_DIR, rel_dir)
                os.makedirs(out_dir, exist_ok=True)
                out_file = os.path.join(out_dir, "windows-x64.json")
                with open(out_file, "w", encoding="utf-8") as mf:
                    json.dump(manifest, mf, indent=2)
                    mf.write("\n")
                print(f"[RAZ-RELEASE] Update manifest diperbarui: {out_file}")

    print(f"[RAZ-RELEASE] Selesai! Halaman rilis: {rel['html_url']}")


if __name__ == "__main__":
    main()
