# NEXORA Windows EXE Packaging (Electron Builder)

Paket ini membangun aplikasi desktop Windows x64 yang **benar-benar valid** (`.exe` NSIS Installer dan Portable PE Executable) dari bundle web NEXORA (`dist/`).

## Build Lokal di Windows (atau runner GitHub Actions `windows-latest`)

```powershell
# 1. Build bundle web NEXORA dari root repo
npm ci
npm run build:win
```

Atau secara manual:

```powershell
npm ci
node scripts/build_windows_exe.mjs
```

Output `.exe` disimpan ke folder `release-windows/`:
- `NEXORA-Setup-0.1.0-x64.exe` (NSIS Installer dengan shortcut Desktop & Start Menu)
- `NEXORA-Portable-0.1.0-x64.exe` (Executable standalone tanpa instalasi)

## Catatan Penting
- Build Windows `.exe` **tidak** pernah dibuat dengan mengganti ekstensi `.apk` atau `.zip`.
- Setiap file `.exe` diverifikasi header PE (`MZ` / `0x4D 0x5A`), ukuran > 0 byte, dan checksum SHA-256 oleh workflow `.github/workflows/nexora-export-builds.yml`.
