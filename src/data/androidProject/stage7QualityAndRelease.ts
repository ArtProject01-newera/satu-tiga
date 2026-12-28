import type { SourceFileEntry } from '../types';

export const stage7QualityAndReleaseFiles: SourceFileEntry[] = [
  {
    path: '.gitignore',
    module: 'root',
    language: 'properties',
    description: 'Mencegah signing keystore, kredensial lokal, dan artefak build ter-commit ke repositori.',
    content: `# Build outputs & IDE caches
.gradle/
build/
**/build/
.idea/
*.iml
captures/
.externalNativeBuild/
.cxx/
local.properties

# Signing keys & secrets — JANGAN PERNAH disimpan di repositori
*.jks
*.keystore
*.p12
*.pepk
keystore.properties
signing.properties
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/perf/NexoraStartupTracker.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Pengukur performa startup cold-start (Application.onCreate -> Activity.onCreate -> First Compose Frame) bebas leak.',
    content: `package com.nexora.system.perf

import java.util.concurrent.atomic.AtomicLong

data class StartupMetrics(
    val appCreateEpochMs: Long,
    val activityCreateMs: Long,
    val firstFrameMs: Long,
    val warmReopenCount: Int
) {
    val totalColdStartMs: Long
        get() = if (firstFrameMs >= appCreateEpochMs && appCreateEpochMs > 0L) {
            firstFrameMs - appCreateEpochMs
        } else 0L
}

object NexoraStartupTracker {
    private val appCreateMs = AtomicLong(0L)
    private val activityCreateMs = AtomicLong(0L)
    private val firstFrameMs = AtomicLong(0L)
    private val reopenCount = AtomicLong(0L)

    fun markAppCreate(elapsedMs: Long) {
        appCreateMs.compareAndSet(0L, elapsedMs)
    }

    fun markActivityCreate(elapsedMs: Long) {
        if (!activityCreateMs.compareAndSet(0L, elapsedMs)) {
            reopenCount.incrementAndGet()
        }
    }

    fun markFirstFrame(elapsedMs: Long): Long {
        firstFrameMs.compareAndSet(0L, elapsedMs)
        return snapshot().totalColdStartMs
    }

    fun snapshot(): StartupMetrics = StartupMetrics(
        appCreateEpochMs = appCreateMs.get(),
        activityCreateMs = activityCreateMs.get(),
        firstFrameMs = firstFrameMs.get(),
        warmReopenCount = reopenCount.get().toInt()
    )

    fun resetForTest() {
        appCreateMs.set(0L)
        activityCreateMs.set(0L)
        firstFrameMs.set(0L)
        reopenCount.set(0L)
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/perf/NexoraMemoryGuard.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Penanganan low-memory / ComponentCallbacks2 trim level terstruktur dengan riwayat terbatas agar tidak leak.',
    content: `package com.nexora.system.perf

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class MemoryPressureLevel {
    NORMAL,
    MODERATE,
    CRITICAL
}

data class MemoryTrimDecision(
    val level: MemoryPressureLevel,
    val trimLevelCode: Int,
    val clearCaches: Boolean,
    val releaseNonEssentialUi: Boolean,
    val summary: String
)

object NexoraMemoryGuard {
    private const val TRIM_UI_HIDDEN = 20
    private const val TRIM_RUNNING_MODERATE = 5
    private const val TRIM_RUNNING_LOW = 10
    private const val TRIM_RUNNING_CRITICAL = 15
    private const val TRIM_BACKGROUND = 40
    private const val TRIM_MODERATE = 60
    private const val TRIM_COMPLETE = 80

    private val _pressure = MutableStateFlow(MemoryPressureLevel.NORMAL)
    val pressure: StateFlow<MemoryPressureLevel> = _pressure.asStateFlow()

    fun evaluateTrimLevel(trimLevel: Int): MemoryTrimDecision = when {
        trimLevel >= TRIM_MODERATE || trimLevel == TRIM_RUNNING_CRITICAL -> MemoryTrimDecision(
            level = MemoryPressureLevel.CRITICAL,
            trimLevelCode = trimLevel,
            clearCaches = true,
            releaseNonEssentialUi = true,
            summary = "Memori kritis (trim=$trimLevel): bersihkan cache & lepaskan UI non-esensial."
        )
        trimLevel >= TRIM_UI_HIDDEN || trimLevel == TRIM_RUNNING_LOW -> MemoryTrimDecision(
            level = MemoryPressureLevel.MODERATE,
            trimLevelCode = trimLevel,
            clearCaches = true,
            releaseNonEssentialUi = false,
            summary = "Tekanan memori sedang (trim=$trimLevel): bersihkan cache ringan."
        )
        trimLevel == TRIM_RUNNING_MODERATE || trimLevel == TRIM_BACKGROUND || trimLevel == TRIM_COMPLETE -> MemoryTrimDecision(
            level = MemoryPressureLevel.MODERATE,
            trimLevelCode = trimLevel,
            clearCaches = true,
            releaseNonEssentialUi = false,
            summary = "Aplikasi di latar / trim moderat ($trimLevel)."
        )
        else -> MemoryTrimDecision(
            level = MemoryPressureLevel.NORMAL,
            trimLevelCode = trimLevel,
            clearCaches = false,
            releaseNonEssentialUi = false,
            summary = "Tekanan memori normal."
        )
    }

    fun recordTrim(trimLevel: Int): MemoryTrimDecision {
        val decision = evaluateTrimLevel(trimLevel)
        _pressure.value = decision.level
        return decision
    }

    fun reset() {
        _pressure.value = MemoryPressureLevel.NORMAL
    }
}
`,
  },
  {
    path: 'core/system/src/test/java/com/nexora/system/perf/NexoraPerfAndMemoryTest.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Unit test JUnit untuk pengukur startup cold-start dan evaluator tekanan memori low-memory.',
    content: `package com.nexora.system.perf

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NexoraPerfAndMemoryTest {
    @Test
    fun startupTrackerComputesColdStartAndCountsReopens() {
        NexoraStartupTracker.resetForTest()
        NexoraStartupTracker.markAppCreate(1_000L)
        NexoraStartupTracker.markActivityCreate(1_120L)
        NexoraStartupTracker.markActivityCreate(1_500L)
        val total = NexoraStartupTracker.markFirstFrame(1_380L)

        assertEquals(380L, total)
        assertEquals(1, NexoraStartupTracker.snapshot().warmReopenCount)
    }

    @Test
    fun memoryGuardEscalatesCriticalAndModerateTrimLevels() {
        NexoraMemoryGuard.reset()
        val normal = NexoraMemoryGuard.evaluateTrimLevel(0)
        assertEquals(MemoryPressureLevel.NORMAL, normal.level)
        assertFalse(normal.clearCaches)

        val moderate = NexoraMemoryGuard.recordTrim(20)
        assertEquals(MemoryPressureLevel.MODERATE, moderate.level)
        assertTrue(moderate.clearCaches)

        val critical = NexoraMemoryGuard.recordTrim(15)
        assertEquals(MemoryPressureLevel.CRITICAL, critical.level)
        assertTrue(critical.releaseNonEssentialUi)
        assertEquals(MemoryPressureLevel.CRITICAL, NexoraMemoryGuard.pressure.value)
    }
}
`,
  },
  {
    path: 'scripts/verify_apk_arm64.sh',
    module: 'ci',
    language: 'bash',
    description: 'Skrip verifikasi APK per-ABI (arm64-v8a / armeabi-v7a): periksa folder lib/, header ELF64/ELF32, minSdk 29 via aapt2, asset web, dan validasi signature via apksigner.',
    content: `#!/usr/bin/env bash
set -euo pipefail

APK="\${1:-}"
REQUIRE_RELEASE_SIGNATURE="\${2:-false}"
EXPECTED_ABI="\${3:-arm64-v8a}"
REQUIRE_PSP_CORE="\${4:-false}"

if [ -z "$APK" ] || [ ! -f "$APK" ]; then
  echo "ERROR: Berkas APK tidak ditemukan: $APK" >&2
  exit 1
fi

if [ "$EXPECTED_ABI" != "arm64-v8a" ] && [ "$EXPECTED_ABI" != "armeabi-v7a" ]; then
  echo "ERROR: EXPECTED_ABI tidak didukung: $EXPECTED_ABI (hanya arm64-v8a atau armeabi-v7a)" >&2
  exit 1
fi

echo "==> Memvalidasi APK: $APK (expected ABI: $EXPECTED_ABI, require PSP core: $REQUIRE_PSP_CORE)"
ABIS=$(unzip -Z1 "$APK" "lib/*" 2>/dev/null | cut -d/ -f2 | sort -u || true)
echo "ABI native terdeteksi: \${ABIS:-<none>}"

if [ -n "$ABIS" ] && [ "$ABIS" != "$EXPECTED_ABI" ]; then
  echo "ERROR: APK wajib HANYA memuat $EXPECTED_ABI, ditemukan: $ABIS" >&2
  exit 1
fi

if [ "$ABIS" != "$EXPECTED_ABI" ]; then
  echo "ERROR: Library native $EXPECTED_ABI (libnexora_native.so) tidak ditemukan di APK!" >&2
  exit 1
fi

echo "==> Memvalidasi paket library native wajib di lib/$EXPECTED_ABI/..."
SO_LIST=$(unzip -Z1 "$APK" "lib/$EXPECTED_ABI/*.so" 2>/dev/null || true)
if ! grep -qx "lib/$EXPECTED_ABI/libnexora_native.so" <<< "$SO_LIST"; then
  echo "ERROR: lib/$EXPECTED_ABI/libnexora_native.so tidak ditemukan di APK!" >&2
  exit 1
fi
if ! grep -qx "lib/$EXPECTED_ABI/libc++_shared.so" <<< "$SO_LIST"; then
  echo "ERROR: lib/$EXPECTED_ABI/libc++_shared.so tidak ditemukan di APK!" >&2
  exit 1
fi
if [ "$REQUIRE_PSP_CORE" = "true" ]; then
  if ! grep -qx "lib/$EXPECTED_ABI/libppsspp_jni.so" <<< "$SO_LIST"; then
    echo "ERROR: lib/$EXPECTED_ABI/libppsspp_jni.so tidak ditemukan di APK PSP!" >&2
    exit 1
  fi
  PSP_ASSETS=$(unzip -Z1 "$APK" "assets/ppsspp/*" 2>/dev/null || true)
  if [ -z "$PSP_ASSETS" ]; then
    echo "ERROR: Direktori assets/ppsspp/ kosong atau hilang di APK PSP!" >&2
    exit 1
  fi
  for req_psp_asset in "LICENSE.TXT" "ppge_atlas.zim" "ui_atlas.zim" "compat.ini" "nexora_ppsspp_manifest.json"; do
    if ! grep -qx "assets/ppsspp/$req_psp_asset" <<< "$PSP_ASSETS"; then
      echo "ERROR: assets/ppsspp/$req_psp_asset hilang di APK PSP!" >&2
      exit 1
    fi
  done
  if grep -iE "\\.(iso|cso|pbp)$|bios" <<< "$PSP_ASSETS"; then
    echo "ERROR: Terdeteksi file game/BIOS terlarang di dalam assets/ppsspp/ APK!" >&2
    exit 1
  fi
  echo "PASS: Seluruh 5 aset wajib PPSSPP (LICENSE.TXT, ppge_atlas.zim, ui_atlas.zim, compat.ini, nexora_ppsspp_manifest.json) terkemas di APK."
fi

READELF_BIN=""
if command -v llvm-readelf >/dev/null 2>&1; then
  READELF_BIN="llvm-readelf"
elif command -v readelf >/dev/null 2>&1; then
  READELF_BIN="readelf"
fi
NM_BIN=""
if command -v llvm-nm >/dev/null 2>&1; then
  NM_BIN="llvm-nm"
elif [ -n "\${ANDROID_NDK_HOME:-}" ] && [ -x "\${ANDROID_NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-nm" ]; then
  NM_BIN="\${ANDROID_NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-nm"
elif command -v nm >/dev/null 2>&1; then
  NM_BIN="nm"
fi
if [ -n "$READELF_BIN" ]; then
  TMP_SO_DIR=$(mktemp -d)
  trap 'rm -rf "$TMP_SO_DIR"' EXIT
  unzip -q "$APK" "lib/$EXPECTED_ABI/*.so" -d "$TMP_SO_DIR"
  SO_COUNT=0
  for so in "$TMP_SO_DIR"/lib/"$EXPECTED_ABI"/*.so; do
    [ -f "$so" ] || continue
    SO_COUNT=$((SO_COUNT + 1))
    SO_BYTES=$(stat -c%s "$so")
    if [ "$SO_BYTES" -le 0 ]; then
      echo "ERROR: Library $(basename "$so") kosong (0 byte)!" >&2
      exit 1
    fi
    if [ "$(basename "$so")" = "libppsspp_jni.so" ] && [ "$SO_BYTES" -lt 102400 ]; then
      echo "ERROR: libppsspp_jni.so terlalu kecil ($SO_BYTES bytes) — dicurigai stub/dummy!" >&2
      exit 1
    fi
    HDR=$("$READELF_BIN" -h "$so")
    if [ "$EXPECTED_ABI" = "arm64-v8a" ]; then
      if ! grep -q "ELF64" <<< "$HDR" || ! grep -q "AArch64" <<< "$HDR"; then
        echo "ERROR: Library $(basename "$so") bukan ELF64 AArch64 yang valid!" >&2
        exit 1
      fi
      echo "ELF OK: $(basename "$so") ($SO_BYTES bytes) -> ELF64 AArch64"
    else
      if ! grep -q "ELF32" <<< "$HDR" || ! grep -qE "Machine:[[:space:]]+ARM$" <<< "$HDR"; then
        echo "ERROR: Library $(basename "$so") bukan ELF32 ARM yang valid!" >&2
        exit 1
      fi
      echo "ELF OK: $(basename "$so") ($SO_BYTES bytes) -> ELF32 ARM"
    fi
    DYN=$("$READELF_BIN" -d "$so")
    if grep -qE "TEXTREL" <<< "$DYN"; then
      echo "ERROR: Library $(basename "$so") memiliki DT_TEXTREL/DF_TEXTREL (non-PIC) — ditolak Android!" >&2
      exit 1
    fi
    if grep -qE "libc\\.so\\.6|ld-linux" <<< "$DYN"; then
      echo "ERROR: Library $(basename "$so") menautkan glibc (libc.so.6/ld-linux) yang tidak kompatibel dengan Android Bionic!" >&2
      exit 1
    fi
    if [ "$(basename "$so")" = "libppsspp_jni.so" ] && grep -q "libc++_shared.so" <<< "$DYN"; then
      echo "ERROR: libppsspp_jni.so menautkan libc++_shared.so (harus menggunakan ANDROID_STL=c++_static)!" >&2
      exit 1
    fi
    if [ "$EXPECTED_ABI" = "armeabi-v7a" ] && grep -q "/system/lib64" <<< "$DYN"; then
      echo "ERROR: Library 32-bit $(basename "$so") mereferensikan /system/lib64!" >&2
      exit 1
    fi
    if [ "$REQUIRE_PSP_CORE" = "true" ] && [ "$(basename "$so")" = "libppsspp_jni.so" ] && [ -n "$NM_BIN" ]; then
      PSP_SYMS=$("$NM_BIN" -D --defined-only "$so" 2>/dev/null || true)
      for req_sym in "JNI_OnLoad" "Java_org_ppsspp_ppsspp_NativeApp_init"; do
        if ! grep -q "$req_sym" <<< "$PSP_SYMS"; then
          echo "ERROR: Simbol wajib $req_sym tidak ditemukan di libppsspp_jni.so ($EXPECTED_ABI)!" >&2
          exit 1
        fi
      done
      echo "JNI OK: libppsspp_jni.so ($EXPECTED_ABI) mengekspor JNI_OnLoad & NativeApp_init"
    fi
  done
  if [ "$SO_COUNT" -eq 0 ]; then
    echo "ERROR: Tidak ada file .so di lib/$EXPECTED_ABI/!" >&2
    exit 1
  fi
  rm -rf "$TMP_SO_DIR"
  trap - EXIT
fi

if command -v aapt2 >/dev/null 2>&1; then
  BADGING=$(aapt2 dump badging "$APK")
  grep -E "package:|minSdkVersion:|sdkVersion:|targetSdkVersion:|native-code:" <<< "$BADGING" || true
  MIN_SDK=$(grep -m1 -oE "(minSdkVersion|sdkVersion):'[0-9]+'" <<< "$BADGING" | grep -oE "[0-9]+" || true)
  if [ -z "$MIN_SDK" ]; then
    XML_MANIFEST=$(aapt2 dump xmltree "$APK" --file AndroidManifest.xml 2>/dev/null || true)
    MIN_SDK_RAW=$(grep -m1 -oE "minSdkVersion[^=]*=[[:space:]]*(\\(type 0x[0-9a-fA-F]+\\))?(0x[0-9a-fA-F]+|[0-9]+)" <<< "$XML_MANIFEST" | grep -oE "(0x[0-9a-fA-F]+|[0-9]+)$" || true)
    if [[ "$MIN_SDK_RAW" == 0x* ]]; then
      MIN_SDK=$((MIN_SDK_RAW))
    else
      MIN_SDK="$MIN_SDK_RAW"
    fi
  fi
  echo "minSdkVersion terdeteksi: \${MIN_SDK:-<none>}"
  if [ "$MIN_SDK" != "29" ]; then
    echo "ERROR: minSdkVersion wajib 29 (Android 10+), ditemukan: \${MIN_SDK:-<none>}." >&2
    exit 1
  fi
fi

echo "==> Memvalidasi paket asset NEXORA Desktop Web UI di dalam APK..."
ASSET_LIST=$(unzip -Z1 "$APK" "assets/*" 2>/dev/null || true)
if ! grep -qx "assets/index.html" <<< "$ASSET_LIST"; then
  echo "ERROR: APK kehilangan assets/index.html — UI NEXORA Desktop Preview tidak terkemas!" >&2
  exit 1
fi
if ! grep -qE "^assets/assets/.+\\.js$" <<< "$ASSET_LIST"; then
  echo "ERROR: APK kehilangan bundle JavaScript Vite di assets/assets/*.js!" >&2
  exit 1
fi
if ! grep -qE "^assets/assets/.+\\.css$" <<< "$ASSET_LIST"; then
  echo "ERROR: APK kehilangan bundle CSS Vite di assets/assets/*.css!" >&2
  exit 1
fi
if ! grep -qE "^assets/(assets|src/assets/images)/nexora_wallpaper_.+\\.(jpg|png|webp)$" <<< "$ASSET_LIST"; then
  echo "ERROR: APK kehilangan asset wallpaper NEXORA!" >&2
  exit 1
fi
echo "PASS: assets/index.html, JS, CSS, dan wallpaper NEXORA terkemas di APK."

if command -v apksigner >/dev/null 2>&1; then
  if [ "$REQUIRE_RELEASE_SIGNATURE" = "true" ]; then
    apksigner verify --verbose --print-certs "$APK"
  else
    apksigner verify "$APK" || echo "WARN: apksigner debug verification warning"
  fi
fi

if command -v apkanalyzer >/dev/null 2>&1; then
  echo "==> Ringkasan apkanalyzer..."
  apkanalyzer apk summary "$APK" || true
  apkanalyzer apk file-size "$APK" || true
  apkanalyzer files list "$APK" | grep "^/lib/" || true
fi

echo "PASS: APK lulus validasi ABI $EXPECTED_ABI, DT_NEEDED Bionic, web asset parity & integritas."
`,
  },
  {
    path: 'docs/STAGE7_AUDIT_AND_RELEASE.md',
    module: 'docs',
    language: 'markdown',
    description: 'Laporan audit kode Stage 7, daftar perbaikan bug nyata, dan panduan GitHub Actions signed release.',
    content: `# NEXORA — Stage 7 Audit, Optimasi & Signed Release

## Temuan Audit & Perbaikan yang Diterapkan
1. **C++20 JNI Compile Error (Fixed)**: \`cpu_features.cpp\` sebelumnya mendefinisikan \`detectCpuDetailsJson()\` sementara \`nexora_native.h\` mendeklarasikan \`probeCpuDetailsJson()\`. Seluruh deklarasi, definisi, dan pemanggilan JNI diselaraskan ke \`probeCpuDetailsJson()\`.
2. **Gradle Unit Test Dependency Error (Fixed)**: Modul \`:runtime:wine-adapter\` memakai \`kotlinx.coroutines.runBlocking\` pada \`WineRuntimePolicyTest.kt\` tanpa dependensi korutin test. Ditambahkan \`testImplementation(libs.kotlinx.coroutines.test)\`.
3. **Crash Risk pada \`PackageInstallResultReceiver\` (Fixed)**: Pemanggilan \`context.startActivity(confirmIntent)\` dibungkus \`runCatching\` sehingga kegagalan intent atau pembatasan background diteruskan bersih ke \`InstallSessionState.Failed\`.
4. **Race Condition pada \`WindowManagerEngine\` (Fixed)**: Pembaruan \`_activeWindowId.value\` dipindahkan ke luar lambda CAS \`_windows.update { ... }\` agar tidak dieksekusi ganda saat retry konkurensi.
5. **Memory Leak & Bounded Logging (Fixed)**: \`NexoraLogger\` kini menggunakan ring buffer maksimum 200 entri. \`NexoraApplication\` menangani \`onTrimMemory(level)\` dan \`onLowMemory()\` melalui \`NexoraMemoryGuard\`.
6. **UI Thread Jank Prevention (Fixed)**: \`GpuManagerPane\`, \`SystemInfoPane\`, dan \`RuntimeManagerPane\` memindahkan probing JNI, \`StatFs\`, dan I/O direktori prefix ke \`Dispatchers.IO\`.
7. **Cold-Start Performance Tracking (Added)**: \`NexoraStartupTracker\` mengukur waktu dari \`Application.onCreate()\` hingga \`Activity.onCreate()\` dan frame Compose pertama via \`SystemClock.elapsedRealtime()\`.
8. **Room Integration Tests (Expanded)**: \`NexoraDatabaseIntegrationTest\` diperluas mencakup seluruh 4 DAO (\`desktop_icons\`, \`runtime_records\`, \`window_states\`, \`apk_install_history\`).
9. **Keamanan Signing Key & CI Release (Hardened)**: \`.gitignore\` memblokir \`*.jks\`, \`*.keystore\`, dan \`keystore.properties\`. Workflow GitHub Actions mendekode \`secrets.NEXORA_KEYSTORE_BASE64\` ke \`$RUNNER_TEMP/nexora-release.jks\`, menandatangani \`assembleRelease\`, memverifikasi ABI \`arm64-v8a\` only, \`minSdk 29\`, \`apksigner verify\`, lalu menghapus keystore sementara pada langkah \`if: always()\`.

## Konfigurasi GitHub Secrets untuk Signed Release APK
Tambahkan Secrets berikut di **Repository Settings → Secrets and variables → Actions**:
- \`NEXORA_KEYSTORE_BASE64\`: output dari \`base64 -w 0 nexora-release.jks\`
- \`NEXORA_KEYSTORE_PASSWORD\`: password keystore
- \`NEXORA_KEY_ALIAS\`: alias kunci signing
- \`NEXORA_KEY_PASSWORD\`: password kunci signing
`,
  },
];
