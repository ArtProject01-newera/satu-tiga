import type { GpuProbeResult } from '../data/types';
import { selectAutoGraphicsBackend } from './builtInRuntimeCatalog';
import type { HostPreflightReport } from './runtimeInstallerEngine';

export type ComponentTestStatus = 'PASSED' | 'FAILED' | 'SKIPPED' | 'UNSUPPORTED';

export interface ComponentTestResult {
  id:
    | 'wine_executable'
    | 'box64_execution'
    | 'mesa_driver_init'
    | 'vulkan_capability'
    | 'opengles_capability'
    | 'runtime_integration';
  name: string;
  componentId: string;
  status: ComponentTestStatus;
  detail: string;
  durationMs: number;
}

export interface RuntimeSelfTestSuite {
  executedAtIso: string;
  environment: 'android_native' | 'web_preview';
  passedCount: number;
  failedCount: number;
  unsupportedCount: number;
  allPassed: boolean;
  results: ComponentTestResult[];
}

/**
 * Honest separated component test runner for the Web Preview environment.
 * Native Wine/Box64/Mesa execution tests strictly return UNSUPPORTED in browsers
 * unless real results arrive from the Android APK native bridge.
 */
export function runBrowserComponentTests(
  preflight: HostPreflightReport | null,
  gpu: GpuProbeResult,
  verifiedComponentIds: readonly string[] = []
): RuntimeSelfTestSuite {
  const verifiedSet = new Set(verifiedComponentIds);
  const autoGpu = selectAutoGraphicsBackend(gpu);
  const results: ComponentTestResult[] = [];

  // 1. Wine executable test
  const t0 = performance.now();
  results.push({
    id: 'wine_executable',
    name: 'Wine Executable Test',
    componentId: 'wine-arm64',
    status: verifiedSet.has('wine-arm64') ? 'SKIPPED' : 'UNSUPPORTED',
    detail: verifiedSet.has('wine-arm64')
      ? 'Arsip terverifikasi, tetapi eksekusi ELF64 bin/wine hanya berjalan di APK Android 10+ arm64-v8a.'
      : 'Binary wine-arm64 belum tersedia/terverifikasi (SHA-256 & URL rilis resmi masih null).',
    durationMs: Math.max(0, Math.round(performance.now() - t0)),
  });

  // 2. Box64 execution test
  const t1 = performance.now();
  results.push({
    id: 'box64_execution',
    name: 'Box64 Execution Test',
    componentId: 'box64-dynarec',
    status: verifiedSet.has('box64-dynarec') ? 'SKIPPED' : 'UNSUPPORTED',
    detail: verifiedSet.has('box64-dynarec')
      ? 'Arsip terverifikasi, tetapi uji dynarec Box64 (bionic/seccomp/W^X) wajib dijalankan di perangkat ARM64.'
      : 'Binary box64-dynarec belum tersedia/terverifikasi untuk diuji.',
    durationMs: Math.max(0, Math.round(performance.now() - t1)),
  });

  // 3. Mesa driver initialization test
  const t2 = performance.now();
  results.push({
    id: 'mesa_driver_init',
    name: 'Mesa Driver Initialization Test',
    componentId: autoGpu.isAdreno ? 'mesa-turnip-adreno' : 'mesa-fallback',
    status: 'UNSUPPORTED',
    detail: autoGpu.isAdreno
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
    componentId: 'mesa-turnip-adreno',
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
    componentId: 'mesa-fallback',
    status: glesOk ? 'PASSED' : 'FAILED',
    detail: glesOk
      ? `Host renderer aktif: ${gpu.apiDetected} (${gpu.version}) · ${gpu.renderer} · Max Texture ${gpu.maxTextureSize}px · ${gpu.extensionsCount} ekstensi.`
      : 'Tidak ada konteks WebGL/OpenGL ES yang tersedia pada host ini.',
    durationMs: Math.max(0, Math.round(performance.now() - t4)),
  });

  // 6. Runtime integration test
  const t5 = performance.now();
  const mesaReady = verifiedSet.has('mesa-turnip-adreno') || verifiedSet.has('mesa-fallback');
  const coreReady =
    verifiedSet.has('wine-arm64') &&
    verifiedSet.has('box64-dynarec') &&
    mesaReady;
  const hostAndroidArm64 = Boolean(
    preflight && preflight.isAndroid && preflight.isArm64 && (preflight.androidVersion ?? 0) >= 10
  );
  results.push({
    id: 'runtime_integration',
    name: 'Runtime Integration Test',
    componentId: 'runtime-engine',
    status: coreReady && hostAndroidArm64 ? 'SKIPPED' : 'UNSUPPORTED',
    detail: !coreReady
      ? 'Ditahan: seluruh komponen inti (wine-arm64, box64-dynarec, mesa-turnip-adreno) belum terverifikasi SHA-256.'
      : 'Eksekusi integrasi prefix terisolasi & Wine launcher hanya tersedia pada APK Android 10+ arm64-v8a.',
    durationMs: Math.max(0, Math.round(performance.now() - t5)),
  });

  const passedCount = results.filter((r) => r.status === 'PASSED').length;
  const failedCount = results.filter((r) => r.status === 'FAILED').length;
  const unsupportedCount = results.filter((r) => r.status === 'UNSUPPORTED').length;

  return {
    executedAtIso: new Date().toISOString(),
    environment: 'web_preview',
    passedCount,
    failedCount,
    unsupportedCount,
    allPassed: failedCount === 0 && unsupportedCount === 0 && results.every((r) => r.status === 'PASSED'),
    results,
  };
}
