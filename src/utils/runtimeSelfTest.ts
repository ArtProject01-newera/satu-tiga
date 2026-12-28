import type { GpuProbeResult } from '../data/types';
import { selectAutoGraphicsBackend } from './builtInRuntimeCatalog';
import type { HostPreflightReport } from './runtimeInstallerEngine';

export type ComponentTestStatus = 'PASSED' | 'FAILED' | 'SKIPPED' | 'UNSUPPORTED';

export interface ComponentTestResult {
  id:
    | 'wine_executable'
    | 'box64_execution'
    | 'box86_execution'
    | 'mesa_driver_init'
    | 'vulkan_capability'
    | 'opengles_capability'
    | 'runtime_integration';
  name: string;
  componentId: string;
  status: ComponentTestStatus;
  detail: string;
  durationMs: number;
  binaryPath?: string | null;
  abiArchitecture?: string | null;
  elfArchitecture?: string | null;
  executablePermission?: boolean | null;
  dependencyStatus?: string | null;
  missingLibraries?: string[];
  exitCode?: number | null;
  stdout?: string | null;
  stderr?: string | null;
  runtimeVersion?: string | null;
  executionMode?: string | null;
  selinuxBlocked?: boolean;
  mountNoExec?: boolean;
  errorCode?: string | null;
}

export interface RuntimeSelfTestSuite {
  executedAtIso: string;
  environment: 'android_native' | 'web_preview';
  targetAbi: 'arm64-v8a' | 'armeabi-v7a';
  passedCount: number;
  failedCount: number;
  unsupportedCount: number;
  allPassed: boolean;
  results: ComponentTestResult[];
}

/**
 * Honest separated component test runner for the Web Preview environment.
 * Native Wine/Box64/Box86/Mesa execution tests strictly return UNSUPPORTED in browsers
 * unless real results arrive from the Android APK native bridge.
 */
export function runBrowserComponentTests(
  preflight: HostPreflightReport | null,
  gpu: GpuProbeResult,
  verifiedComponentIds: readonly string[] = [],
  targetAbi: 'arm64-v8a' | 'armeabi-v7a' = 'arm64-v8a'
): RuntimeSelfTestSuite {
  const isArmv7 = targetAbi === 'armeabi-v7a';
  const verifiedSet = new Set(verifiedComponentIds);
  const autoGpu = selectAutoGraphicsBackend(gpu);
  const results: ComponentTestResult[] = [];

  // 1. Box translator execution test (runs before Wine per startup sequence)
  const t0 = performance.now();
  if (isArmv7) {
    results.push({
      id: 'box86_execution',
      name: 'Box86 Execution Test (Opsional)',
      componentId: 'box86-dynarec',
      status: verifiedSet.has('box86-dynarec') ? 'SKIPPED' : 'UNSUPPORTED',
      detail: verifiedSet.has('box86-dynarec')
        ? 'Arsip terverifikasi, tetapi uji Box86 (ELF32 EM_ARM=40) wajib dijalankan di perangkat Android ARMv7 32-bit.'
        : 'Binary box86-dynarec belum tersedia/terverifikasi. Box64 tidak digunakan pada perangkat ARMv7.',
      durationMs: Math.max(0, Math.round(performance.now() - t0)),
      abiArchitecture: targetAbi,
      executionMode: 'web_preview',
    });
  } else {
    results.push({
      id: 'box64_execution',
      name: 'Box64 Execution Test',
      componentId: 'box64-dynarec',
      status: verifiedSet.has('box64-dynarec') ? 'SKIPPED' : 'UNSUPPORTED',
      detail: verifiedSet.has('box64-dynarec')
        ? 'Arsip terverifikasi, tetapi uji dynarec Box64 (bionic/seccomp/W^X) wajib dijalankan di perangkat ARM64.'
        : 'Binary box64-dynarec belum tersedia/terverifikasi untuk diuji.',
      durationMs: Math.max(0, Math.round(performance.now() - t0)),
      abiArchitecture: targetAbi,
      executionMode: 'web_preview',
    });
  }

  // 2. Wine executable test (runs after Box64/Box86 verification)
  const t1 = performance.now();
  const wineId = isArmv7 ? 'wine-arm32' : 'wine-arm64';
  results.push({
    id: 'wine_executable',
    name: isArmv7 ? 'Wine 32-bit Executable Test' : 'Wine Executable Test',
    componentId: wineId,
    status: verifiedSet.has(wineId) ? 'SKIPPED' : 'UNSUPPORTED',
    detail: verifiedSet.has(wineId)
      ? isArmv7
        ? 'Arsip terverifikasi, tetapi eksekusi ELF32 ARM (EM_ARM=40) bin/wine hanya berjalan di APK Android 10+ armeabi-v7a.'
        : 'Arsip terverifikasi, tetapi eksekusi ELF64 bin/wine hanya berjalan di APK Android 10+ arm64-v8a.'
      : isArmv7
        ? 'Binary wine-arm32 (ELF32 EM_ARM=40) belum tersedia/terverifikasi untuk perangkat ARMv7 32-bit.'
        : 'Binary wine-arm64 belum tersedia/terverifikasi (SHA-256 & URL rilis resmi masih null).',
    durationMs: Math.max(0, Math.round(performance.now() - t1)),
    abiArchitecture: targetAbi,
    executionMode: 'web_preview',
  });

  // 3. Mesa / Graphics backend initialization test
  const t2 = performance.now();
  const gfxComponentId = isArmv7
    ? 'mesa-fallback-armv7'
    : autoGpu.isAdreno
      ? 'mesa-turnip-adreno'
      : 'mesa-fallback';
  results.push({
    id: 'mesa_driver_init',
    name: isArmv7 ? 'Graphics Backend Init Test (ARMv7)' : 'Mesa Driver Initialization Test',
    componentId: gfxComponentId,
    status: 'UNSUPPORTED',
    detail: isArmv7
      ? 'Mode ARMv7 memakai Vulkan sistem / OpenGL ES 3.0+ (Turnip dinonaktifkan); validasi native wajib dijalankan di perangkat Android ARMv7.'
      : autoGpu.isAdreno
        ? 'GPU Adreno terdeteksi, tetapi library Turnip (libvulkan_freedreno.so) belum dibundel/dimuat di browser.'
        : `GPU ${autoGpu.vendorDetected} bukan Adreno — Turnip dinonaktifkan otomatis; dlopen Mesa hanya diuji di APK Android native.`,
    durationMs: Math.max(0, Math.round(performance.now() - t2)),
  });

  // 4. Vulkan capability test
  const t3 = performance.now();
  const isSoftware = gpu.isSoftwareRenderer;
  results.push({
    id: 'vulkan_capability',
    name: 'Vulkan Capability Test',
    componentId: gfxComponentId,
    status: 'UNSUPPORTED',
    detail: isSoftware
      ? `Software renderer terdeteksi (${gpu.renderer}); Vulkan hardware tidak dapat dikonfirmasi dari browser.`
      : `Web browser tidak mengekspos libvulkan.so native. Pengujian Vulkan loader wajib dijalankan melalui JNI NativeEngineProbe pada APK Android 10+.`,
    durationMs: Math.max(0, Math.round(performance.now() - t3)),
  });

  // 5. OpenGL ES / WebGL host capability test (actually runs live in browser!)
  const t4 = performance.now();
  const glesOk = gpu.apiDetected === 'WebGL2' || gpu.apiDetected === 'WebGL1';
  results.push({
    id: 'opengles_capability',
    name: 'OpenGL ES / WebGL Capability Test',
    componentId: isArmv7 ? 'mesa-fallback-armv7' : 'mesa-fallback',
    status: glesOk ? 'PASSED' : 'FAILED',
    detail: glesOk
      ? `Host renderer aktif: ${gpu.apiDetected} (${gpu.version}) · ${gpu.renderer} · Max Texture ${gpu.maxTextureSize}px · ${gpu.extensionsCount} ekstensi.`
      : 'Tidak ada konteks WebGL/OpenGL ES yang tersedia pada host ini.',
    durationMs: Math.max(0, Math.round(performance.now() - t4)),
  });

  // 6. Runtime integration test
  const t5 = performance.now();
  const mesaReady = isArmv7
    ? verifiedSet.has('mesa-fallback-armv7')
    : verifiedSet.has('mesa-turnip-adreno') || verifiedSet.has('mesa-fallback');
  const coreReady = isArmv7
    ? verifiedSet.has('wine-arm32') && mesaReady
    : verifiedSet.has('wine-arm64') &&
      verifiedSet.has('box64-dynarec') &&
      mesaReady;
  const hostMatches = isArmv7
    ? Boolean(preflight && preflight.isAndroid && !preflight.isArm64 && (preflight.androidVersion ?? 0) >= 10)
    : Boolean(preflight && preflight.isAndroid && preflight.isArm64 && (preflight.androidVersion ?? 0) >= 10);
  results.push({
    id: 'runtime_integration',
    name: 'Runtime Integration Test',
    componentId: 'runtime-engine',
    status: coreReady && hostMatches ? 'SKIPPED' : 'UNSUPPORTED',
    detail: !coreReady
      ? isArmv7
        ? 'Ditahan: runtime ARMv7 32-bit (wine-arm32, mesa-fallback-armv7) belum tersedia/terverifikasi SHA-256 & ELF32 EM_ARM (40).'
        : 'Ditahan: seluruh komponen inti (wine-arm64, box64-dynarec, mesa-turnip-adreno) belum terverifikasi SHA-256.'
      : isArmv7
        ? 'Eksekusi integrasi prefix Win32 & Wine 32-bit hanya tersedia pada APK Android 10+ armeabi-v7a.'
        : 'Eksekusi integrasi prefix terisolasi & Wine launcher hanya tersedia pada APK Android 10+ arm64-v8a.',
    durationMs: Math.max(0, Math.round(performance.now() - t5)),
  });

  const passedCount = results.filter((r) => r.status === 'PASSED').length;
  const failedCount = results.filter((r) => r.status === 'FAILED').length;
  const unsupportedCount = results.filter((r) => r.status === 'UNSUPPORTED').length;

  return {
    executedAtIso: new Date().toISOString(),
    environment: 'web_preview',
    targetAbi,
    passedCount,
    failedCount,
    unsupportedCount,
    allPassed: failedCount === 0 && unsupportedCount === 0 && results.every((r) => r.status === 'PASSED'),
    results,
  };
}
