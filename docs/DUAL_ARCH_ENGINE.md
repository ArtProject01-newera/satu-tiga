# NEXORA Dual Architecture Engine (ARM64 & ARMv7)

## Arsitektur

| Target | Android ABI | Translator | Wine | ELF Wajib | Page Alignment |
| --- | --- | --- | --- | --- | --- |
| ARM64 | `arm64-v8a` | Box64 | Wine 64-bit | ELF64 `EM_AARCH64` (183) | 16 KB |
| ARMv7 | `armeabi-v7a` | Box86 | Wine 32-bit | ELF32 `EM_ARM` (40) | 4 KB |

## Komponen Kotlin (`:runtime:builtin`)

- `DeviceDetector.kt`: mendeteksi CPU hardware, `Build.SUPPORTED_ABIS`, `SUPPORTED_64_BIT_ABIS`, `SUPPORTED_32_BIT_ABIS`, `Process.is64Bit()`, RAM, API level, GPU, Vulkan, dan OpenGL ES secara terpisah.
- `ArchitectureManager.kt`: mode `AUTO` dan `MANUAL` kompatibel; memblokir pemuatan library 64-bit di proses 32-bit atau OS 32-bit.
- `RuntimeManager.kt`: direktori terisolasi per-ABI (`abi/arm64-v8a/` & `abi/armeabi-v7a/`), validasi manifest, SHA-256, ELF, dependensi, repair, update, dan rollback otomatis.

## Workflow GitHub Actions

- `.github/workflows/build-arm64.yml` — build & validasi runtime ARM64 independen (`runtime-arm64-bundle`).
- `.github/workflows/build-armv7.yml` — build & validasi runtime ARMv7 independen (`runtime-armv7-bundle`).
- `.github/workflows/validate-runtime.yml` — validasi manifest, SHA-256, header XZ/ZIP/ELF, dan anti-kontaminasi ABI.
- `.github/workflows/nexora-android-build.yml` — menghasilkan dua artefak APK terpisah: `NEXORA-ARM64-APK` (`NEXORA-ARM64.apk`) dan `NEXORA-ARMv7-32bit-APK` (`NEXORA-ARMv7-32bit.apk`).

## Status UI & Lifecycle

- `SUPPORTED_ARM64`
- `SUPPORTED_ARMV7`
- `PARTIALLY_SUPPORTED`
- `UNSUPPORTED_ARCHITECTURE`
- `RUNTIME_NOT_INSTALLED`
- `RUNTIME_VERIFICATION_FAILED`
- `INSTALLATION_COMPLETE`

## Batasan Jujur

- Keberhasilan kompilasi APK tidak berarti Wine atau grafis Windows otomatis berjalan.
- Upstream `ptitSeb/box86` menargetkan Linux ARM32 glibc; dukungan penuh Android Bionic membutuhkan patch dan pengujian perangkat nyata.
- Turnip Vulkan hanya dipilih pada GPU Qualcomm Adreno dengan driver terverifikasi; `SYSTEM_VULKAN` tidak dipaksa saat Vulkan tidak tersedia.
