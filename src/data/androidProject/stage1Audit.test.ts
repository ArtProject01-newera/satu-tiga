import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_ANDROID_SOURCE_FILES, findSourceFileByPath } from './index';

test('no Android source file is empty or duplicate', () => {
  const seen = new Set<string>();
  for (const file of ALL_ANDROID_SOURCE_FILES) {
    assert.ok(file.content.trim().length > 0, `File kosong terdeteksi: ${file.path}`);
    assert.ok(!seen.has(file.path), `File duplikat terdeteksi: ${file.path}`);
    seen.add(file.path);
  }
});

test('every module declared in settings.gradle.kts has its own build.gradle.kts', () => {
  const settings = findSourceFileByPath('settings.gradle.kts');
  assert.ok(settings, 'settings.gradle.kts wajib ada');

  const includes = Array.from(settings.content.matchAll(/include\("(:[^"]+)"\)/g)).map((m) => m[1]);
  assert.equal(includes.length, 10);

  for (const mod of includes) {
    const gradlePath = `${mod.slice(1).replace(/:/g, '/')}/build.gradle.kts`;
    const gradleFile = findSourceFileByPath(gradlePath);
    assert.ok(gradleFile, `Modul ${mod} kehilangan ${gradlePath}`);
    assert.match(gradleFile.content, /minSdk\s*=\s*29/, `${gradlePath} wajib minSdk = 29`);
    if (mod === ':app') {
      const codeOnly = gradleFile.content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      assert.match(codeOnly, /include\("arm64-v8a",\s*"armeabi-v7a"\)/, `${gradlePath} wajib menyertakan split ABI arm64-v8a & armeabi-v7a`);
      assert.ok(!codeOnly.includes('abiFilters'), `${gradlePath} tidak boleh menggabungkan ndk.abiFilters dengan splits.abi`);
    } else {
      assert.match(
        gradleFile.content,
        /abiFilters\s*\+=\s*listOf\("arm64-v8a",\s*"armeabi-v7a"\)/,
        `${gradlePath} wajib mengunci abiFilters arm64-v8a dan armeabi-v7a`
      );
    }
  }
});

test('no forbidden ABIs appear in build scripts or CMakeLists.txt', () => {
  const forbidden = ['"armeabi"', '"x86"', '"x86_64"', '"mips"', '"mips64"'];
  const buildFiles = ALL_ANDROID_SOURCE_FILES.filter(
    (f) =>
      f.path.endsWith('build.gradle.kts') || f.path.endsWith('CMakeLists.txt')
  );
  for (const file of buildFiles) {
    if (file.path === 'build.gradle.kts') continue; // contains verification task list
    for (const abi of forbidden) {
      assert.ok(
        !file.content.includes(abi),
        `ABI terlarang ${abi} terdeteksi di ${file.path}`
      );
    }
  }
});

test('Stage 1 DI, Manifest resources, API 29 guards, and C++20 JNI contract are consistent', () => {
  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml');
  assert.ok(manifest);
  const requiredFiles = [
    'app/src/main/java/com/nexora/desktop/di/NexoraContainer.kt',
    'app/src/main/java/com/nexora/desktop/NexoraApplication.kt',
    'app/src/main/java/com/nexora/desktop/MainActivity.kt',
    'app/src/main/res/values/strings.xml',
    'app/src/main/res/values/colors.xml',
    'app/src/main/res/values/themes.xml',
    'app/src/main/res/drawable/ic_launcher_background.xml',
    'app/src/main/res/drawable/ic_launcher_foreground.xml',
    'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    'app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml',
    'app/src/main/res/xml/network_security_config.xml',
    'app/src/main/res/xml/data_extraction_rules.xml',
    'core/native/src/main/cpp/nexora_native.h',
    'core/native/consumer-rules.pro',
    '.github/workflows/nexora-android-build.yml',
    '.github/workflows/nexora-quality-check.yml',
    '.github/workflows/nexora-release.yml',
  ];
  for (const p of requiredFiles) {
    assert.ok(findSourceFileByPath(p), `File Stage 1 wajib hilang: ${p}`);
  }

  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt');
  assert.ok(shell);
  assert.ok(!shell.content.includes('wineAdapter.status().name'), 'Bug .status().name tidak boleh ada');
  assert.ok(shell.content.includes('container.wineBackend.status().state.name'));

  const apkMgr = findSourceFileByPath(
    'core/system/src/main/java/com/nexora/system/apk/ApkPackageInstallerManager.kt'
  );
  assert.ok(apkMgr);
  assert.ok(
    apkMgr.content.includes('Build.VERSION.SDK_INT >= Build.VERSION_CODES.S'),
    'PendingIntent.FLAG_MUTABLE wajib di-guard untuk Android 10/11'
  );

  const cmake = findSourceFileByPath('core/native/src/main/cpp/CMakeLists.txt');
  assert.ok(cmake);
  assert.ok(cmake.content.includes('CMAKE_CXX_STANDARD 20'));
  assert.ok(cmake.content.includes('arm64-v8a'));
  assert.ok(cmake.content.includes('armeabi-v7a'));
  assert.ok(cmake.content.includes('_FILE_OFFSET_BITS=64'));
});

test('Stage 2 Jetpack Compose desktop shell components are wired and complete', () => {
  const stage2Files = [
    'app/src/main/java/com/nexora/desktop/ui/DesktopModels.kt',
    'app/src/main/java/com/nexora/desktop/ui/DesktopWallpaperLayer.kt',
    'app/src/main/java/com/nexora/desktop/ui/DesktopShortcutsGrid.kt',
    'app/src/main/java/com/nexora/desktop/ui/StartMenuAndAppDrawer.kt',
    'app/src/main/java/com/nexora/desktop/ui/ClockCalendarPopover.kt',
    'app/src/main/java/com/nexora/desktop/ui/NotificationCenterPanel.kt',
  ];
  for (const p of stage2Files) {
    const f = findSourceFileByPath(p);
    assert.ok(f, `File Stage 2 wajib ada: ${p}`);
    assert.ok(f.content.trim().length > 100, `File Stage 2 terlalu pendek: ${p}`);
  }

  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt');
  assert.ok(shell);
  for (const symbol of [
    'DesktopWallpaperLayer',
    'DesktopShortcutsGrid',
    'StartMenuAndAppDrawer',
    'ClockCalendarPopover',
    'NotificationCenterPanel',
    'setTaskbarCentered',
    'container.wineBackend.status().state.name',
  ]) {
    assert.ok(shell.content.includes(symbol), `NexoraDesktopShell.kt wajib memanggil ${symbol}`);
  }

  const prefs = findSourceFileByPath('core/data/src/main/java/com/nexora/data/NexoraPreferences.kt');
  assert.ok(prefs);
  assert.ok(prefs.content.includes('suspend fun updateTaskbarCentered('));
});

test('Stage 3 internal window manager, lifecycle, keyboard, and Room v2 persistence are wired', () => {
  const stage3Files = [
    'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowLifecycleController.kt',
    'app/src/main/java/com/nexora/desktop/ui/DesktopWindowFrame.kt',
    'app/src/main/java/com/nexora/desktop/ui/WindowSnapPreviewOverlay.kt',
    'app/src/main/java/com/nexora/desktop/ui/WindowKeyboardHandler.kt',
  ];
  for (const p of stage3Files) {
    const f = findSourceFileByPath(p);
    assert.ok(f, `File Stage 3 wajib ada: ${p}`);
    assert.ok(f.content.trim().length > 100, `File Stage 3 terlalu pendek: ${p}`);
  }

  const db = findSourceFileByPath('core/data/src/main/java/com/nexora/data/NexoraDatabase.kt');
  assert.ok(db);
  assert.ok(db.content.includes('WindowStateEntity'));
  assert.ok(db.content.includes('MIGRATION_1_2'));
  const verMatch = db.content.match(/version\s*=\s*(\d+)/);
  assert.ok(verMatch && Number(verMatch[1]) >= 2, 'Room DB version wajib >= 2 untuk window_states');

  const engine = findSourceFileByPath('core/windowmanager/src/main/java/com/nexora/windowmanager/WindowManagerEngine.kt');
  assert.ok(engine);
  for (const sym of [
    'ResizeEdge',
    'WindowLifecycleState',
    'resizeFromEdge',
    'cycleFocus',
    'detectSnapPreviewZone',
    'onViewportChanged',
    'restoreState',
    'onHostPause',
    'onHostResume',
  ]) {
    assert.ok(engine.content.includes(sym), `WindowManagerEngine.kt wajib memiliki ${sym}`);
  }

  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt');
  assert.ok(shell);
  for (const sym of [
    'DesktopWindowFrame',
    'WindowSnapPreviewOverlay',
    'handleDesktopKeyEvent',
    'WindowLifecycleController',
    'saveWindowStates',
    'deleteWindowState',
    'toggleTaskbarWindow',
    'container.wineBackend.status().state.name',
  ]) {
    assert.ok(shell.content.includes(sym), `NexoraDesktopShell.kt wajib memanggil ${sym}`);
  }
});

test('Stage 4 SAF File Explorer, APK ARM64 Inspector, PackageInstaller consent flow, and Room v3 are wired', () => {
  const stage4Files = [
    'core/system/src/main/java/com/nexora/system/apk/ApkArm64Inspector.kt',
    'app/src/main/java/com/nexora/desktop/ui/SafFileExplorerPane.kt',
    'app/src/main/java/com/nexora/desktop/ui/ApkManagerPane.kt',
    'core/system/src/test/java/com/nexora/system/apk/ApkArm64InspectorTest.kt',
    'core/system/src/test/java/com/nexora/system/files/SafFileSortingAndSearchTest.kt',
  ];
  for (const p of stage4Files) {
    const f = findSourceFileByPath(p);
    assert.ok(f, `File Stage 4 wajib ada: ${p}`);
    assert.ok(f.content.trim().length > 100, `File Stage 4 terlalu pendek: ${p}`);
  }

  const db = findSourceFileByPath('core/data/src/main/java/com/nexora/data/NexoraDatabase.kt');
  assert.ok(db);
  assert.ok(db.content.includes('ApkInstallHistoryEntity'));
  assert.ok(db.content.includes('MIGRATION_2_3'));
  assert.ok(db.content.includes('MIGRATION_3_4'));
  assert.ok(db.content.includes('version = 4'));

  const saf = findSourceFileByPath('core/system/src/main/java/com/nexora/system/files/SafFileManager.kt');
  assert.ok(saf);
  for (const sym of ['takePersistableReadPermission', 'searchRecursive', 'readMetadata', 'SafSortField', 'SafResult']) {
    assert.ok(saf.content.includes(sym), `SafFileManager.kt wajib memiliki ${sym}`);
  }

  const apk = findSourceFileByPath('core/system/src/main/java/com/nexora/system/apk/ApkPackageInstallerManager.kt');
  assert.ok(apk);
  for (const sym of [
    'STATUS_PENDING_USER_ACTION',
    'canRequestPackageInstalls',
    'abandonSession',
    'mapStatusToRecoveryHint',
    'ApkInstallStateBus',
    'Build.VERSION.SDK_INT >= Build.VERSION_CODES.S',
  ]) {
    assert.ok(apk.content.includes(sym), `ApkPackageInstallerManager.kt wajib memiliki ${sym}`);
  }

  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt');
  assert.ok(shell);
  assert.ok(shell.content.includes('SafFileExplorerPane'));
  assert.ok(shell.content.includes('ApkManagerPane'));
  assert.ok(shell.content.includes('container.wineBackend.status().state.name'));
});

test('Stage 5 GPU Manager, System Info, C++20 JNI JSON probes, DataStore preference, and JUnit tests are wired', () => {
  const stage5Files = [
    'app/src/main/java/com/nexora/desktop/ui/GpuManagerPane.kt',
    'app/src/main/java/com/nexora/desktop/ui/SystemInfoPane.kt',
    'core/system/src/test/java/com/nexora/system/gpu/GpuSelectorTest.kt',
    'core/system/src/test/java/com/nexora/system/info/CompatibilityEvaluatorTest.kt',
  ];
  for (const p of stage5Files) {
    const f = findSourceFileByPath(p);
    assert.ok(f, `File Stage 5 wajib ada: ${p}`);
    assert.ok(f.content.trim().length > 100, `File Stage 5 terlalu pendek: ${p}`);
  }

  const gpuCpp = findSourceFileByPath('core/native/src/main/cpp/gpu_probe.cpp');
  assert.ok(gpuCpp);
  for (const sym of ['probeGpuDetailsJson', 'vkCreateInstance', 'vkEnumeratePhysicalDevices', 'eglCreatePbufferSurface', 'glGetString']) {
    assert.ok(gpuCpp.content.includes(sym), `gpu_probe.cpp wajib memiliki ${sym}`);
  }

  const cpuCpp = findSourceFileByPath('core/native/src/main/cpp/cpu_features.cpp');
  assert.ok(cpuCpp);
  assert.ok(cpuCpp.content.includes('probeCpuDetailsJson'));
  assert.ok(cpuCpp.content.includes('getauxval'));

  const prefs = findSourceFileByPath('core/data/src/main/java/com/nexora/data/NexoraPreferences.kt');
  assert.ok(prefs);
  assert.ok(prefs.content.includes('updateGraphicsPreference'));

  const sysInfo = findSourceFileByPath('core/system/src/main/java/com/nexora/system/info/SystemInfoProvider.kt');
  assert.ok(sysInfo);
  for (const sym of ['StatFs', 'CompatibilityEvaluator', 'formatDiagnosticReport']) {
    assert.ok(sysInfo.content.includes(sym), `SystemInfoProvider.kt wajib memiliki ${sym}`);
  }

  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt');
  assert.ok(shell);
  assert.ok(shell.content.includes('GpuManagerPane'));
  assert.ok(shell.content.includes('SystemInfoPane'));
  assert.ok(shell.content.includes('setGraphicsPreference'));
  assert.ok(shell.content.includes('container.wineBackend.status().state.name'));
});

test('Stage 6 modular Windows Runtime Manager, PE inspector, prefix manager, installer, and Box64 validator are wired', () => {
  const stage6Files = [
    'runtime/api/src/main/java/com/nexora/runtime/api/PeExecutableInspector.kt',
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/WinePrefixManager.kt',
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeInstaller.kt',
    'app/src/main/java/com/nexora/desktop/ui/RuntimeManagerPane.kt',
    'runtime/api/src/test/java/com/nexora/runtime/api/PeExecutableInspectorTest.kt',
    'runtime/wine-adapter/src/test/java/com/nexora/runtime/wine/WineRuntimePolicyTest.kt',
  ];
  for (const p of stage6Files) {
    const f = findSourceFileByPath(p);
    assert.ok(f, `File Stage 6 wajib ada: ${p}`);
    assert.ok(f.content.trim().length > 100, `File Stage 6 terlalu pendek: ${p}`);
  }

  const api = findSourceFileByPath('runtime/api/src/main/java/com/nexora/runtime/api/RuntimeBackend.kt');
  assert.ok(api);
  for (const sym of ['UNSUPPORTED', 'RuntimeExecutionPlan', 'RuntimePrefixConfig', 'PrefixManagerContract', 'planExecution']) {
    assert.ok(api.content.includes(sym), `RuntimeBackend.kt wajib memiliki ${sym}`);
  }

  const box64 = findSourceFileByPath('runtime/box64-validator/src/main/java/com/nexora/runtime/box64/Box64CompatibilityValidator.kt');
  assert.ok(box64);
  assert.ok(box64.content.includes('evaluateChecks'));
  assert.ok(box64.content.includes('VALIDATION_REQUIRED'));

  const container = findSourceFileByPath('app/src/main/java/com/nexora/desktop/di/NexoraContainer.kt');
  assert.ok(container);
  assert.ok(container.content.includes('prefixManager'));
  assert.ok(container.content.includes('runtimeInstaller'));

  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt');
  assert.ok(shell);
  assert.ok(shell.content.includes('RuntimeManagerPane'));
  assert.ok(shell.content.includes('container.wineBackend.status().state.name'));
});

test('Stage 7 audit fixes, perf/memory guards, APK verification, and GitHub Actions signed release are hardened', () => {
  const stage7Files = [
    '.gitignore',
    'core/system/src/main/java/com/nexora/system/perf/NexoraStartupTracker.kt',
    'core/system/src/main/java/com/nexora/system/perf/NexoraMemoryGuard.kt',
    'core/system/src/test/java/com/nexora/system/perf/NexoraPerfAndMemoryTest.kt',
    'scripts/verify_apk_arm64.sh',
    'docs/STAGE7_AUDIT_AND_RELEASE.md',
  ];
  for (const p of stage7Files) {
    const f = findSourceFileByPath(p);
    assert.ok(f, `File Stage 7 wajib ada: ${p}`);
    assert.ok(f.content.trim().length > 80, `File Stage 7 terlalu pendek: ${p}`);
  }

  // .gitignore blocks signing keys
  const gitignore = findSourceFileByPath('.gitignore')!;
  assert.ok(gitignore.content.includes('*.jks'));
  assert.ok(gitignore.content.includes('*.keystore'));
  assert.ok(gitignore.content.includes('keystore.properties'));

  // JNI symbol match across .h / cpu_features.cpp / nexora_native.cpp
  const nativeHeader = findSourceFileByPath('core/native/src/main/cpp/nexora_native.h')!;
  const cpuCpp = findSourceFileByPath('core/native/src/main/cpp/cpu_features.cpp')!;
  const nativeCpp = findSourceFileByPath('core/native/src/main/cpp/nexora_native.cpp')!;
  assert.ok(nativeHeader.content.includes('probeCpuDetailsJson'));
  assert.ok(cpuCpp.content.includes('probeCpuDetailsJson'));
  assert.ok(nativeCpp.content.includes('probeCpuDetailsJson'));
  assert.ok(!cpuCpp.content.includes('detectCpuDetailsJson'));

  // wine-adapter unit test dependency
  const wineGradle = findSourceFileByPath('runtime/wine-adapter/build.gradle.kts')!;
  assert.ok(wineGradle.content.includes('kotlinx.coroutines.test'));

  // Expanded Room integration test
  const dbTest = findSourceFileByPath('core/data/src/androidTest/java/com/nexora/data/NexoraDatabaseIntegrationTest.kt')!;
  assert.ok(dbTest.content.includes('persistsAndReadsAllFourTables'));

  // Safe PackageInstallResultReceiver & bounded logger
  const apkMgr = findSourceFileByPath('core/system/src/main/java/com/nexora/system/apk/ApkPackageInstallerManager.kt')!;
  assert.ok(apkMgr.content.includes('runCatching'));
  const logger = findSourceFileByPath('core/system/src/main/java/com/nexora/system/logging/NexoraLogger.kt')!;
  assert.ok(logger.content.includes('trimBuffer'));
  assert.ok(logger.content.includes('recentEntries'));

  // WindowManagerEngine updates _activeWindowId outside CAS lambda
  const wmEngine = findSourceFileByPath('core/windowmanager/src/main/java/com/nexora/windowmanager/WindowManagerEngine.kt')!;
  const updateIdx = wmEngine.content.indexOf('_windows.update');
  const activeAssignIdx = wmEngine.content.indexOf('_activeWindowId.value = topVisible');
  assert.ok(updateIdx !== -1 && activeAssignIdx > updateIdx);

  // NexoraApplication & MainActivity lifecycle hooks
  const appKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/NexoraApplication.kt')!;
  assert.ok(appKt.content.includes('NexoraStartupTracker.markAppCreate'));
  assert.ok(appKt.content.includes('onTrimMemory'));
  assert.ok(appKt.content.includes('NexoraMemoryGuard'));

  const mainKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainKt.content.includes('NexoraStartupTracker.markActivityCreate'));
  assert.ok(mainKt.content.includes('reportFullyDrawn'));

  // UI thread I/O moved to Dispatchers.IO
  for (const panePath of [
    'app/src/main/java/com/nexora/desktop/ui/GpuManagerPane.kt',
    'app/src/main/java/com/nexora/desktop/ui/SystemInfoPane.kt',
    'app/src/main/java/com/nexora/desktop/ui/RuntimeManagerPane.kt',
  ]) {
    const pane = findSourceFileByPath(panePath)!;
    assert.ok(pane.content.includes('Dispatchers.IO'), `${panePath} wajib memakai Dispatchers.IO`);
  }

  // GitHub Actions 3-workflow suite: build, quality check, and hardened signed release (dual-ABI)
  const buildCi = findSourceFileByPath('.github/workflows/nexora-android-build.yml')!;
  const qualityCi = findSourceFileByPath('.github/workflows/nexora-quality-check.yml')!;
  const releaseCi = findSourceFileByPath('.github/workflows/nexora-release.yml')!;
  assert.ok(buildCi.content.includes('name: NEXORA Android Build'));
  assert.ok(buildCi.content.includes('NEXORA-ARM64-debug.apk'));
  assert.ok(buildCi.content.includes('NEXORA-ARMv7-32bit-debug.apk'));
  assert.ok(buildCi.content.includes('NEXORA-ARM64.apk'));
  assert.ok(buildCi.content.includes('NEXORA-ARMv7-32bit.apk'));
  assert.ok(buildCi.content.includes('verifyAllowedAbiPolicy'));
  assert.ok(buildCi.content.includes('testDebugUnitTest'));
  assert.ok(buildCi.content.includes('scripts/verify_apk_arm64.sh'));
  assert.ok(qualityCi.content.includes('name: NEXORA Quality Check'));
  assert.ok(qualityCi.content.includes('lintDebug'));
  assert.ok(qualityCi.content.includes('testDebugUnitTest'));
  assert.ok(qualityCi.content.includes('THIRD_PARTY_NOTICES.md'));
  assert.ok(releaseCi.content.includes('name: NEXORA Release'));
  assert.ok(releaseCi.content.includes('NEXORA-ARM64.apk'));
  assert.ok(releaseCi.content.includes('NEXORA-ARMv7-32bit.apk'));
  assert.ok(releaseCi.content.includes('NEXORA_KEYSTORE_BASE64'));
  assert.ok(releaseCi.content.includes('scripts/verify_apk_arm64.sh'));
  assert.ok(releaseCi.content.includes('if: always()'));
  assert.ok(releaseCi.content.includes('rm -f "$RUNNER_TEMP/nexora-release.jks"'));
  assert.ok(releaseCi.content.includes('workflow_dispatch'));
});

test('Stage 8 Premium Desktop UI Redesign modules and safe Android control contracts exist', () => {
  const stage8Files = [
    'core/ui/src/main/java/com/nexora/ui/theme/NexoraGlassTheme.kt',
    'core/data/src/main/java/com/nexora/data/NexoraPremiumPrefs.kt',
    'core/system/src/main/java/com/nexora/system/control/AndroidSystemControlBridge.kt',
    'app/src/main/java/com/nexora/desktop/ui/DynamicIslandBar.kt',
    'app/src/main/java/com/nexora/desktop/ui/DesktopWidgetsLayer.kt',
    'app/src/main/java/com/nexora/desktop/ui/ControlCenterPanel.kt',
    'app/src/main/java/com/nexora/desktop/ui/NexoraLockscreenOverlay.kt',
    'app/src/main/java/com/nexora/desktop/ui/DesktopContextMenu.kt',
    'core/system/src/test/java/com/nexora/system/control/SystemControlPolicyTest.kt',
    'docs/STAGE8_PREMIUM_UI.md',
  ];
  for (const p of stage8Files) {
    const f = findSourceFileByPath(p);
    assert.ok(f, `File Stage 8 wajib ada: ${p}`);
    assert.ok(f.content.trim().length > 80, `File Stage 8 terlalu pendek: ${p}`);
  }

  const bridge = findSourceFileByPath(
    'core/system/src/main/java/com/nexora/system/control/AndroidSystemControlBridge.kt'
  )!;
  assert.ok(bridge.content.includes('Settings.Panel.ACTION_INTERNET_CONNECTIVITY'));
  assert.ok(bridge.content.includes('shouldReduceVisualEffects'));

  const lockscreen = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/ui/NexoraLockscreenOverlay.kt'
  )!;
  assert.ok(lockscreen.content.includes('BiometricPrompt'));
  assert.ok(lockscreen.content.includes('TIDAK menggantikan keamanan lockscreen'));
});

test('Gradle Kotlin DSL, dependencies, Kotlin declarations, and escaping have zero build-blocking regressions', () => {
  const rootGradle = findSourceFileByPath('build.gradle.kts')!;
  assert.ok(rootGradle.content.includes('sources.files.filter'));
  assert.ok(!rootGradle.content.includes('sources.filter {'));
  assert.ok(rootGradle.content.includes('exclude("build.gradle.kts")'));

  const coreUiGradle = findSourceFileByPath('core/ui/build.gradle.kts')!;
  assert.ok(coreUiGradle.content.includes('libs.androidx.core.ktx'));

  const wineGradle = findSourceFileByPath('runtime/wine-adapter/build.gradle.kts')!;
  assert.ok(wineGradle.content.includes('libs.androidx.datastore.preferences'));

  const runtimeInstaller = findSourceFileByPath(
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeInstaller.kt'
  )!;
  const oneClickInstaller = findSourceFileByPath(
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/OneClickRuntimeInstaller.kt'
  )!;
  assert.ok(runtimeInstaller.content.includes('class RuntimeInstaller'));
  assert.ok(oneClickInstaller.content.includes('class OneClickRuntimeInstaller'));

  for (const file of ALL_ANDROID_SOURCE_FILES) {
    assert.ok(!file.content.includes('\u0000'), `Literal NUL byte terdeteksi di ${file.path}`);
  }

  const extractor = findSourceFileByPath(
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeExtractor.kt'
  )!;
  assert.ok(extractor.content.includes("'\\u0000'"));
  assert.ok(extractor.content.includes('startsWith("\\\\")'));

  const resizeMgr = findSourceFileByPath(
    'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowResizeManager.kt'
  )!;
  assert.ok(!resizeMgr.content.includes('enum class ResizeEdge'));

  // WorkManager KTX 2.9.1 & RuntimeChecksumVerifier / RuntimeDownloadManager integrity
  const catalog = findSourceFileByPath('gradle/libs.versions.toml')!;
  assert.ok(catalog.content.includes('workRuntime = "2.9.1"'));
  assert.ok(catalog.content.includes('androidx-work-runtime-ktx'));
  assert.ok(wineGradle.content.includes('libs.androidx.work.runtime.ktx'));

  const checksum = findSourceFileByPath(
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeChecksumVerifier.kt'
  )!;
  assert.ok(checksum.content.includes('replace("\\\\s+".toRegex(), "")'));

  const downloader = findSourceFileByPath(
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeDownloadManager.kt'
  )!;
  for (const sym of [
    'import androidx.work.CoroutineWorker',
    'import androidx.work.WorkerParameters',
    'import androidx.work.WorkManager',
    'import androidx.work.Data',
    'import androidx.work.Constraints',
    'import androidx.work.NetworkType',
    'import androidx.work.OneTimeWorkRequestBuilder',
    'import androidx.work.ListenableWorker',
    'override suspend fun doWork(): ListenableWorker.Result',
    'ListenableWorker.Result.success()',
    'ListenableWorker.Result.retry()',
    'ListenableWorker.Result.failure()',
    'setProgress(',
  ]) {
    assert.ok(downloader.content.includes(sym), `RuntimeDownloadManager.kt wajib memiliki ${sym}`);
  }
});

test('NexoraDesktopShell constraints scope, Room API exposure, and ProGuard rules are valid', () => {
  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt')!;
  const boxWithConstraintsStart = shell.content.indexOf('BoxWithConstraints(');
  const boxWithConstraintsBody = shell.content.indexOf(') {', boxWithConstraintsStart);
  assert.ok(boxWithConstraintsStart !== -1 && boxWithConstraintsBody > boxWithConstraintsStart);
  const boxWithConstraintsHeader = shell.content.slice(boxWithConstraintsStart, boxWithConstraintsBody);
  assert.ok(
    !boxWithConstraintsHeader.includes('constraints.'),
    'constraints tidak boleh diakses di dalam modifier BoxWithConstraints'
  );
  assert.ok(
    shell.content.includes('val maxWidthDp: Dp = this@BoxWithConstraints.maxWidth'),
    'maxWidth wajib disimpan ke variabel lokal maxWidthDp: Dp dengan receiver eksplisit BoxWithConstraints'
  );
  assert.ok(
    !shell.content.includes('maxWidth = maxWidth,'),
    'maxWidth tidak boleh dipanggil melalui implicit receiver di dalam scope Box bersarang'
  );
  assert.ok(
    shell.content.includes('import androidx.lifecycle.compose.LocalLifecycleOwner'),
    'NexoraDesktopShell.kt wajib memakai androidx.lifecycle.compose.LocalLifecycleOwner'
  );
  assert.ok(
    shell.content.includes('container.database.openHelper.databaseName'),
    'NexoraDesktopShell.kt tetap harus mengakses databaseName via Room openHelper API'
  );

  const dataGradle = findSourceFileByPath('core/data/build.gradle.kts')!;
  assert.ok(
    dataGradle.content.includes('api(libs.androidx.room.runtime)'),
    ':core:data wajib mengekspor androidx.room.runtime dengan api()'
  );
  assert.ok(
    dataGradle.content.includes('api(libs.androidx.room.ktx)'),
    ':core:data wajib mengekspor androidx.room.ktx dengan api()'
  );

  const appGradle = findSourceFileByPath('app/build.gradle.kts')!;
  assert.ok(
    appGradle.content.includes('implementation(libs.androidx.room.runtime)'),
    ':app wajib mendeklarasikan androidx.room.runtime'
  );
  assert.ok(
    appGradle.content.includes('implementation(libs.androidx.room.ktx)'),
    ':app wajib mendeklarasikan androidx.room.ktx'
  );

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('com.nexora.data.*Entity'));
  assert.ok(proguard.content.includes('com.nexora.data.NexoraDatabase'));
  assert.ok(!proguard.content.includes('com.nexora.data.entity.**'));

  // JUnit 4 @Test methods must return Unit (void) — never infer Boolean from tmp.deleteRecursively()
  const wineTest = findSourceFileByPath(
    'runtime/wine-adapter/src/test/java/com/nexora/runtime/wine/WineRuntimePolicyTest.kt'
  )!;
  assert.ok(
    !wineTest.content.includes('fun launchExecutableAlwaysFailsWhileNotIntegrated() = runBlocking'),
    'JUnit 4 @Test tidak boleh menggunakan expression body = runBlocking yang dapat mengembalikan non-Unit'
  );
  assert.ok(wineTest.content.includes('fun launchExecutableAlwaysFailsWhileNotIntegrated() {'));

  // verify_apk_arm64.sh must keep strict minSdkVersion == 29 check without SIGPIPE or sdkVersion-only fragility
  const verifyScript = findSourceFileByPath('scripts/verify_apk_arm64.sh')!;
  assert.ok(verifyScript.content.includes('(minSdkVersion|sdkVersion)'));
  assert.ok(verifyScript.content.includes('aapt2 dump xmltree'));
  assert.ok(verifyScript.content.includes('if [ "$MIN_SDK" != "29" ]; then'));
  assert.ok(!verifyScript.content.includes('echo "$BADGING" | grep -q'));
});

test('Android APK & Web Preview enforce full-screen edge-to-edge display without letterboxing or raw-pixel grid collapse', () => {
  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.content.includes('<supports-screens'), 'AndroidManifest.xml wajib mendeklarasikan <supports-screens>');
  assert.ok(manifest.content.includes('android:resizeableActivity="true"'));
  assert.ok(manifest.content.includes('android:screenOrientation="landscape"'));
  assert.ok(!manifest.content.includes('android:screenOrientation="portrait"'));
  assert.ok(!manifest.content.includes('android:maxAspectRatio'));
  assert.ok(!manifest.content.includes('android:minAspectRatio'));
  assert.ok(manifest.content.includes('android.max_aspect'));
  assert.ok(manifest.content.includes('android:value="3.0"'));

  const themes = findSourceFileByPath('app/src/main/res/values/themes.xml')!;
  assert.ok(themes.content.includes('shortEdges'), 'themes.xml wajib memakai cutout mode shortEdges');
  assert.ok(themes.content.includes('enforceStatusBarContrast'));
  assert.ok(themes.content.includes('enforceNavigationBarContrast'));
  assert.ok(!themes.content.includes('navigationBarColor">@color/'));

  const mainActivity = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainActivity.content.includes('enableEdgeToEdge('));
  assert.ok(mainActivity.content.includes('WindowCompat.setDecorFitsSystemWindows(window, false)'));
  assert.ok(mainActivity.content.includes('LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES'));
  assert.ok(mainActivity.content.includes('LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS'));
  assert.ok(mainActivity.content.includes('window.isStatusBarContrastEnforced = false'));
  assert.ok(mainActivity.content.includes('window.isNavigationBarContrastEnforced = false'));
  assert.ok(mainActivity.content.includes('WebViewAssetLoader.Builder()'));
  assert.ok(mainActivity.content.includes('NexoraWebViewBridge'));
  assert.ok(mainActivity.content.includes('"NexoraAndroidBridge"'));
  assert.ok(mainActivity.content.includes('assets.open("index.html")'));
  assert.ok(mainActivity.content.includes('clearCacheOnAppUpdate'));
  assert.ok(mainActivity.content.includes('--nexora-safe-top'));
  assert.ok(!mainActivity.content.includes('NexoraDesktopShell('), 'MainActivity tidak boleh lagi merender utility Compose shell sebagai halaman utama');
  assert.ok(mainActivity.content.includes('ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE'));
  assert.ok(mainActivity.content.includes('DEFAULT_DISPLAY_SCALE = 0.75f'));
  assert.ok(mainActivity.content.includes('PREFS_DISPLAY = "nexora_display_prefs"'));

  assert.ok(manifest.content.includes('android.permission.INTERNET'));
  assert.ok(manifest.content.includes('<queries>'));
  assert.ok(manifest.content.includes('com.android.chrome'));

  const appGradle = findSourceFileByPath('app/build.gradle.kts')!;
  assert.ok(appGradle.content.includes('implementation(libs.androidx.webkit)'));
  assert.ok(appGradle.content.includes('versionCode = 2'));

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('-keepattributes JavascriptInterface'));
  assert.ok(proguard.content.includes('com.nexora.desktop.bridge.NexoraWebViewBridge'));

  const catalog = findSourceFileByPath('gradle/libs.versions.toml')!;
  assert.ok(catalog.content.includes('androidx-webkit'));

  const verifyScript = findSourceFileByPath('scripts/verify_apk_arm64.sh')!;
  assert.ok(verifyScript.content.includes('assets/index.html'));
  assert.ok(verifyScript.content.includes('nexora_wallpaper_'));

  const buildWorkflow = findSourceFileByPath('.github/workflows/nexora-android-build.yml')!;
  assert.ok(buildWorkflow.content.includes('rm -rf "$PROJECT_DIR"'));
  assert.ok(buildWorkflow.content.includes('npm run build'));
  assert.ok(buildWorkflow.content.includes('cp -R dist/. "$PROJECT_DIR/app/src/main/assets/"'));

  const releaseWorkflow = findSourceFileByPath('.github/workflows/nexora-release.yml')!;
  assert.ok(releaseWorkflow.content.includes('rm -rf "$PROJECT_DIR"'));
  assert.ok(releaseWorkflow.content.includes('npm run build'));
  assert.ok(releaseWorkflow.content.includes('cp -R dist/. "$PROJECT_DIR/app/src/main/assets/"'));

  const grid = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/DesktopShortcutsGrid.kt')!;
  assert.ok(grid.content.includes('LocalDensity.current'), 'DesktopShortcutsGrid wajib memakai konversi dp->px');
  assert.ok(!grid.content.includes('val cellW = 92f'));
  assert.ok(!grid.content.includes('val cellH = 100f'));
  assert.ok(grid.content.includes('taskbarReserveDp: Dp = 52.dp'));
  assert.ok(!grid.content.includes('56.dp.toPx()'));

  const wallpaper = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/DesktopWallpaperLayer.kt')!;
  assert.ok(wallpaper.content.includes('Canvas(modifier = Modifier.fillMaxSize())'));
  assert.ok(!wallpaper.content.includes('Offset(1400f, 2200f)'));

  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt')!;
  assert.ok(shell.content.includes('WindowInsets.systemBars.union(WindowInsets.displayCutout).asPaddingValues()'));
  assert.ok(shell.content.includes('windowEngine.updateViewportMetrics('));
  assert.ok(shell.content.includes('taskbarReserveDp = taskbarHeightDp'));
  assert.ok(shell.content.includes('.coerceAtLeast(0.dp)'));
  assert.ok(!shell.content.includes('usableWidthDp = (maxWidthDp - safeStartDp - safeEndDp).coerceAtLeast(240.dp)'));
  assert.ok(!shell.content.includes('usableHeightDp = (maxHeightDp - safeTopDp - safeBottomDp - taskbarHeightDp).coerceAtLeast(180.dp)'));
  assert.ok(shell.content.includes('maxAvailableWidth ='));
  assert.ok(shell.content.includes('maxAvailableHeight ='));
  assert.ok(
    shell.content.indexOf('windowEngine.updateViewportMetrics(', shell.content.indexOf('LaunchedEffect(Unit)')) <
      shell.content.indexOf('windowEngine.restoreState('),
    'windowEngine.updateViewportMetrics harus dipanggil sebelum restoreState'
  );
  assert.ok(
    shell.content.indexOf('windowEngine.updateViewportMetrics(', shell.content.indexOf('LaunchedEffect(desktopViewportW')) <
      shell.content.indexOf('windowEngine.onViewportChanged('),
    'windowEngine.updateViewportMetrics harus dipanggil sebelum onViewportChanged'
  );

  const windowFrame = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/DesktopWindowFrame.kt')!;
  assert.ok(windowFrame.content.includes('minOf(300.dp, maxWidth)'));
  assert.ok(windowFrame.content.includes('minOf(220.dp, usableHeight)'));

  const startMenu = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/StartMenuAndAppDrawer.kt')!;
  assert.ok(startMenu.content.includes('maxAvailableWidth: Dp'));
  assert.ok(startMenu.content.includes('maxAvailableHeight: Dp'));
  assert.ok(startMenu.content.includes('horizontalScroll'));

  const calendar = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/ClockCalendarPopover.kt')!;
  assert.ok(calendar.content.includes('maxAvailableWidth: Dp'));
  assert.ok(calendar.content.includes('verticalScroll'));

  const notif = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NotificationCenterPanel.kt')!;
  assert.ok(notif.content.includes('maxAvailableWidth: Dp'));
  assert.ok(notif.content.includes('maxAvailableHeight: Dp'));

  const wmEngine = findSourceFileByPath('core/windowmanager/src/main/java/com/nexora/windowmanager/WindowManagerEngine.kt')!;
  assert.ok(wmEngine.content.includes('fun updateViewportMetrics('));
  assert.ok(wmEngine.content.includes('val safeMinW = min(minWidthPx, viewportW)'));
  assert.ok(!wmEngine.content.includes('max(minHeightPx, viewportH - taskbarHeightPx)'));
});

test('Android Desktop shortcuts use BuiltInAppRegistry as single source of truth with non-destructive Room migration', () => {
  // BUG 2: BuiltInAppRegistry defines canonical 4 desktop shortcuts and versioned migration metadata
  const registry = findSourceFileByPath('app/src/main/java/com/nexora/desktop/apps/BuiltInAppRegistry.kt')!;
  assert.ok(registry.content.includes('const val DESKTOP_SHORTCUTS_VERSION: Int = 3'));
  assert.ok(registry.content.includes('BuiltInAppDescriptor("thispc", "This PC"'));
  assert.ok(registry.content.includes('BuiltInAppDescriptor("uninstaller", "Uninstaller"'));
  assert.ok(registry.content.includes('BuiltInAppDescriptor("settings", "Settings"'));
  assert.ok(registry.content.includes('BuiltInAppDescriptor("controlpanel", "Control Panel"'));
  assert.ok(registry.content.includes('BuiltInAppDescriptor("browser", "Browser"'));
  assert.ok(registry.content.includes('BuiltInAppDescriptor("recycle", "Recycle Bin"'));
  assert.ok(registry.content.includes('val legacyDeveloperDesktopIds: Set<String>'));
  for (const devId of ['"runtime"', '"apk"', '"gpu"', '"sysinfo"', '"roadmap"']) {
    assert.ok(registry.content.includes(devId), `hidden/legacy ID wajib mencakup ${devId}`);
  }

  // BUG 1: DesktopCatalog derives strictly from BuiltInAppRegistry.desktopShortcuts (no old developer list)
  const models = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/DesktopModels.kt')!;
  assert.ok(models.content.includes('BuiltInAppRegistry.desktopShortcuts'));
  assert.ok(models.content.includes('object DesktopIconMigration'));
  assert.ok(!models.content.includes('DesktopAppShortcut("runtime"'));
  assert.ok(!models.content.includes('DesktopAppShortcut("apk"'));
  assert.ok(!models.content.includes('DesktopAppShortcut("gpu"'));
  assert.ok(!models.content.includes('DesktopAppShortcut("sysinfo"'));
  assert.ok(!models.content.includes('DesktopAppShortcut("roadmap"'));

  // Start Menu derives from BuiltInAppRegistry.startMenuApps with no Runtime/Pengembangan developer categories
  const startMenu = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/StartMenuAndAppDrawer.kt')!;
  assert.ok(startMenu.content.includes('BuiltInAppRegistry.startMenuApps'));
  assert.ok(!startMenu.content.includes('DesktopCatalog.apps'));
  assert.ok(!startMenu.content.includes('"Runtime"'));
  assert.ok(!startMenu.content.includes('"Pengembangan"'));

  // BUG 3: Non-destructive Room MIGRATION_3_4 & DataStore desktop_shortcuts_version (no fallbackToDestructiveMigration)
  const db = findSourceFileByPath('core/data/src/main/java/com/nexora/data/NexoraDatabase.kt')!;
  assert.ok(db.content.includes('suspend fun deleteByIds(appIds: List<String>)'));
  assert.ok(db.content.includes('val MIGRATION_3_4'));
  assert.ok(db.content.includes('INSERT OR IGNORE INTO desktop_icons'));
  assert.ok(db.content.includes("DELETE FROM desktop_icons WHERE appId IN ('files', 'runtime', 'apk', 'gpu', 'sysinfo', 'settings', 'roadmap')"));
  assert.ok(db.content.includes('.addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4)'));
  assert.ok(!db.content.includes('fallbackToDestructiveMigration'));
  assert.ok(!db.content.includes('DROP TABLE'));

  const prefs = findSourceFileByPath('core/data/src/main/java/com/nexora/data/NexoraPreferences.kt')!;
  assert.ok(prefs.content.includes('val desktopShortcutsVersion: Int = 1'));
  assert.ok(prefs.content.includes('desktop_shortcuts_version'));
  assert.ok(prefs.content.includes('suspend fun updateDesktopShortcutsVersion('));

  const repo = findSourceFileByPath('core/data/src/main/java/com/nexora/data/repository/DesktopRepository.kt')!;
  assert.ok(repo.content.includes('suspend fun removeIcons(appIds: List<String>)'));
  assert.ok(repo.content.includes('suspend fun setDesktopShortcutsVersion(version: Int)'));

  // BUG 4 & 5: NexoraDesktopShell uses BuiltInAppRegistry, DesktopIconMigration, routes thispc/uninstaller/recycle/roadmap, and keeps dev tools under Advanced Tools
  const shell = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt')!;
  assert.ok(shell.content.includes('BuiltInAppRegistry.desktopShortcuts'));
  assert.ok(shell.content.includes('DesktopIconMigration.planMigration('));
  assert.ok(shell.content.includes('container.desktopRepository.removeIcons(plan.idsToRemove)'));
  assert.ok(shell.content.includes('container.desktopRepository.setDesktopShortcutsVersion('));
  assert.ok(shell.content.includes('container.desktopRepository.desktopIcons.first()'));
  assert.ok(!shell.content.includes('DesktopCatalog.apps'));
  for (const route of ['"thispc" ->', '"uninstaller" ->', '"recycle" ->', '"roadmap" ->', 'Advanced Tools (Developer)']) {
    assert.ok(shell.content.includes(route), `NexoraDesktopShell.kt wajib menangani ${route}`);
  }

  // Distinct icon mapping for all 4 desktop shortcuts
  const grid = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/DesktopShortcutsGrid.kt')!;
  for (const id of ['"thispc" ->', '"uninstaller" ->', '"chrome" ->', '"recycle" ->']) {
    assert.ok(grid.content.includes(id), `DesktopShortcutsGrid.kt wajib memetakan ikon untuk ${id}`);
  }

  const contextMenu = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/DesktopContextMenu.kt')!;
  assert.ok(contextMenu.content.includes('onOpenThisPc'));
  assert.ok(contextMenu.content.includes('onOpenUninstaller'));
  assert.ok(contextMenu.content.includes('onOpenRecycleBin'));

  // Icon registries & launcher cover all 4 IDs
  const winIcons = findSourceFileByPath('core/ui/src/main/java/com/nexora/ui/icons/WindowsIconRegistry.kt')!;
  assert.ok(winIcons.content.includes('"thispc" to'));
  assert.ok(winIcons.content.includes('"recycle" to'));
  const builtInIcons = findSourceFileByPath('core/ui/src/main/java/com/nexora/ui/icons/BuiltInIconRegistry.kt')!;
  assert.ok(builtInIcons.content.includes('"uninstaller" to'));
  const launcher = findSourceFileByPath('core/system/src/main/java/com/nexora/system/launcher/ApplicationLaunchManager.kt')!;
  assert.ok(launcher.content.includes('"chrome" to "com.android.chrome"'));

  // JUnit migration test exists
  const migrationTest = findSourceFileByPath('app/src/test/java/com/nexora/desktop/ui/DesktopIconMigrationTest.kt')!;
  assert.ok(migrationTest.content.includes('legacyDeveloperIconsAreRemovedAndNewShortcutsAdded'));
  assert.ok(migrationTest.content.includes('preservesUserArrangedPositionsWithoutSlotCollision'));
});

test('GitHub Actions workflows stay synced, hardened, and npm dependencies match Vite 8', async () => {
  const fs = await import('node:fs');
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')) as {
    devDependencies: Record<string, string>;
  };
  assert.match(
    pkg.devDependencies.esbuild ?? '',
    /^\^?0\.(27|28)\.\d+$/,
    'esbuild devDependency must satisfy Vite 8 peer dependency (^0.27.0 || ^0.28.0)'
  );
  assert.ok(fs.existsSync('package-lock.json'), 'package-lock.json must exist for deterministic npm ci');
  const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')) as {
    packages: Record<string, { version?: string; integrity?: string; optional?: boolean }>;
  };
  assert.equal(lock.packages['node_modules/esbuild']?.version, '0.28.2', 'package-lock.json must resolve esbuild 0.28.2');
  for (const binding of [
    'node_modules/@rolldown/binding-win32-x64-msvc',
    'node_modules/@rolldown/binding-linux-x64-gnu',
    'node_modules/@esbuild/win32-x64',
    'node_modules/@esbuild/linux-x64',
    'node_modules/@tailwindcss/oxide-win32-x64-msvc',
    'node_modules/lightningcss-win32-x64-msvc',
  ]) {
    const entry = lock.packages[binding];
    assert.ok(entry, `package-lock.json must include cross-platform optional binding ${binding}`);
    assert.ok(entry.integrity?.startsWith('sha512-'), `${binding} must include a SHA-512 integrity hash`);
  }
  assert.ok(!fs.existsSync('electron'), 'electron/ directory must be removed completely');
  assert.ok(!fs.existsSync('scripts/build_windows_exe.mjs'), 'scripts/build_windows_exe.mjs must be removed completely');
  assert.ok(!fs.existsSync('.github/workflows/nexora-export-builds.yml'), 'nexora-export-builds.yml must be removed completely');
  assert.ok(fs.existsSync('.github/workflows/nexora-runtime-build.yml'), 'nexora-runtime-build.yml must remain present');

  const workflows = [
    {
      path: '.github/workflows/nexora-android-build.yml',
      reportMkdir: 'mkdir -p "$GITHUB_WORKSPACE/ci-artifacts/reports"',
      requiresKeystoreHardening: true,
    },
    {
      path: '.github/workflows/nexora-quality-check.yml',
      reportMkdir: 'mkdir -p "$GITHUB_WORKSPACE/ci-reports" "$GITHUB_WORKSPACE/ci-reports/lint" "$GITHUB_WORKSPACE/ci-reports/tests"',
      requiresKeystoreHardening: false,
    },
    {
      path: '.github/workflows/nexora-release.yml',
      reportMkdir: 'mkdir -p "$GITHUB_WORKSPACE/release-artifacts/reports"',
      requiresKeystoreHardening: true,
    },
  ];

  for (const wf of workflows) {
    const diskContent = fs.readFileSync(wf.path, 'utf8');
    const embedded = findSourceFileByPath(wf.path);
    assert.ok(embedded, `Embedded workflow missing: ${wf.path}`);
    assert.equal(embedded.content, diskContent, `${wf.path} must stay byte-for-byte synced with buildAndCiFiles.ts`);

    const npmCiIdx = diskContent.indexOf('npm ci');
    const tsxIdx = diskContent.indexOf('npx tsx -e');
    assert.ok(npmCiIdx !== -1 && tsxIdx !== -1 && npmCiIdx < tsxIdx, `${wf.path} must run npm ci before npx tsx`);
    assert.ok(!diskContent.includes('npx --yes tsx'), `${wf.path} must not use unpinned npx --yes tsx`);

    const resolveIdx = diskContent.indexOf('id: project');
    const firstMkdirIdx = diskContent.indexOf(wf.reportMkdir);
    assert.ok(firstMkdirIdx !== -1 && firstMkdirIdx < resolveIdx, `${wf.path} must create report directories before resolving project`);

    const alwaysIdx = diskContent.lastIndexOf('if: always()\n        shell: bash\n        run: |\n          set -euo pipefail\n          ' + wf.reportMkdir);
    assert.ok(alwaysIdx !== -1, `${wf.path} must ensure report directory exists inside if: always() summary step`);
    assert.ok(diskContent.includes("steps.project.outputs.layout || 'unknown'"), `${wf.path} must guard layout output fallback`);

    assert.ok(diskContent.includes('actions/checkout@v6'), `${wf.path} must use Node 24 actions/checkout@v6`);
    assert.ok(diskContent.includes('actions/setup-node@v6'), `${wf.path} must use Node 24 actions/setup-node@v6`);
    assert.ok(diskContent.includes('actions/setup-java@v5'), `${wf.path} must use Node 24 actions/setup-java@v5`);
    assert.ok(diskContent.includes('android-actions/setup-android@v4'), `${wf.path} must use Node 24 android-actions/setup-android@v4`);
    assert.ok(diskContent.includes('gradle/actions/setup-gradle@v5'), `${wf.path} must use Node 24 gradle/actions/setup-gradle@v5`);
    assert.ok(diskContent.includes('actions/upload-artifact@v6'), `${wf.path} must use Node 24 actions/upload-artifact@v6`);

    if (wf.requiresKeystoreHardening) {
      assert.ok(
        diskContent.includes("tr -d '[:space:]' | base64 --decode > \"$RUNNER_TEMP/nexora-release.jks\""),
        `${wf.path} must strip whitespace before base64 keystore decode`
      );
      assert.ok(
        diskContent.includes('if [ ! -s "$RUNNER_TEMP/nexora-release.jks" ]; then'),
        `${wf.path} must verify decoded keystore is non-empty`
      );
    }
  }

  const qualityContent = fs.readFileSync('.github/workflows/nexora-quality-check.yml', 'utf8');
  assert.ok(qualityContent.includes('npm run lint'));
  assert.ok(qualityContent.includes('npx tsx --test src/data/androidProject/stage1Audit.test.ts src/utils/*.test.ts'));
  const releaseContent = fs.readFileSync('.github/workflows/nexora-release.yml', 'utf8');
  assert.ok(releaseContent.includes('softprops/action-gh-release@v3'));
});

test('Runtime Manager ARM64 engine wiring, JNI bridges, atomic installer, and CI workflow stay consistent', async () => {
  const fs = await import('node:fs');

  const builtinGradle = findSourceFileByPath('runtime/builtin/build.gradle.kts');
  assert.ok(builtinGradle, 'runtime/builtin/build.gradle.kts wajib ada');
  assert.ok(builtinGradle.content.includes('minSdk = 29'));
  assert.ok(builtinGradle.content.includes('abiFilters += listOf("arm64-v8a", "armeabi-v7a")'));
  assert.ok(!builtinGradle.content.includes('kotlinx.serialization'));

  const catalogKt = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCatalog.kt')!;
  assert.ok(!catalogKt.content.includes('import kotlinx.serialization'));
  assert.ok(!catalogKt.content.includes('@Serializable'));
  assert.ok(catalogKt.content.includes('org.json.JSONObject'));

  const cmake = findSourceFileByPath('core/native/src/main/cpp/CMakeLists.txt')!;
  assert.ok(cmake.content.includes('runtime_installer_jni.cpp'));
  assert.ok(cmake.content.includes('runtime_engine_probe_jni.cpp'));
  assert.ok(cmake.content.includes('max-page-size=16384'));
  assert.ok(cmake.content.includes('max-page-size=4096'));

  const nativeRuntimeProbe = findSourceFileByPath('runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/NativeRuntimeProbe.kt')!;
  assert.ok(nativeRuntimeProbe.content.includes('getPageSizeBytes'));
  assert.ok(nativeRuntimeProbe.content.includes('getAvailableStorageBytes'));
  assert.ok(nativeRuntimeProbe.content.includes('isArm64Compiled'));
  assert.ok(nativeRuntimeProbe.content.includes('isArm32Compiled'));
  assert.ok(nativeRuntimeProbe.content.includes('getPointerSizeBytes'));

  const nativeEngineProbe = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/NativeEngineProbe.kt')!;
  assert.ok(nativeEngineProbe.content.includes('isArm64Abi'));
  assert.ok(nativeEngineProbe.content.includes('isArm32Abi'));
  assert.ok(nativeEngineProbe.content.includes('getCompiledAbi'));
  assert.ok(nativeEngineProbe.content.includes('getPointerSizeBytes'));
  assert.ok(nativeEngineProbe.content.includes('hasVulkanLoader'));

  const appGradle = findSourceFileByPath('app/build.gradle.kts')!;
  assert.ok(appGradle.content.includes('implementation(project(":runtime:builtin"))'));

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('com.nexora.runtime.wine.NativeRuntimeProbe'));
  assert.ok(proguard.content.includes('com.nexora.runtime.builtin.NativeEngineProbe'));

  const container = findSourceFileByPath('app/src/main/java/com/nexora/desktop/di/NexoraContainer.kt')!;
  assert.ok(container.content.includes('runtimeBootstrapper'));
  assert.ok(container.content.includes('RuntimeHealthChecker(builtInRuntimeRepository, runtimeIntegrityManager)'));

  const packageManager = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimePackageManager.kt')!;
  assert.ok(packageManager.content.includes('commitAtomically'));
  assert.ok(packageManager.content.includes('isElfForAbi'));
  assert.ok(packageManager.content.includes('repairComponent'));
  assert.ok(packageManager.content.includes('updateComponent'));

  const db = findSourceFileByPath('core/data/src/main/java/com/nexora/data/NexoraDatabase.kt')!;
  assert.ok(db.content.includes('suspend fun getById(runtimeId: String)'));
  assert.ok(db.content.includes('suspend fun deleteById(runtimeId: String)'));
  assert.ok(db.content.includes('suspend fun deleteAll()'));

  const verifyScript = findSourceFileByPath('scripts/verify_apk_arm64.sh')!;
  assert.ok(verifyScript.content.includes('ELF64'));
  assert.ok(verifyScript.content.includes('AArch64'));
  assert.ok(verifyScript.content.includes('ELF32'));
  assert.ok(verifyScript.content.includes('armeabi-v7a'));
  assert.ok(verifyScript.content.includes('libc++_shared.so'));
  assert.ok(verifyScript.content.includes('libnexora_native.so'));
  assert.ok(verifyScript.content.includes('libc\\.so\\.6'));
  assert.ok(verifyScript.content.includes('PASS: APK lulus validasi ABI $EXPECTED_ABI'));

  const auditDoc = findSourceFileByPath('docs/ARMV7_NATIVE_AUDIT.md');
  assert.ok(auditDoc, 'docs/ARMV7_NATIVE_AUDIT.md wajib ada');
  assert.ok(auditDoc.content.includes('27.2.12479018'));
  assert.ok(auditDoc.content.includes('libc++_shared.so'));
  assert.ok(auditDoc.content.includes('Tidak Tersedia / Belum Teruji'));

  const runtimeWfPath = '.github/workflows/nexora-runtime-build.yml';
  const diskWf = fs.readFileSync(runtimeWfPath, 'utf8');
  const embeddedWf = findSourceFileByPath(runtimeWfPath);
  assert.ok(embeddedWf, `${runtimeWfPath} wajib terdaftar di buildAndCiFiles.ts`);
  assert.equal(embeddedWf.content, diskWf, `${runtimeWfPath} harus sinkron byte-for-byte dengan buildAndCiFiles.ts`);
  assert.ok(diskWf.includes('llvm-readelf'));
  assert.ok(diskWf.includes('llvm-nm'));
  assert.ok(diskWf.includes('REQUIRED_JNI_SYMBOLS'));
  assert.ok(diskWf.includes('elf-dynamic-armeabi-v7a.txt'));
  assert.ok(diskWf.includes('elf-segments-armeabi-v7a.txt'));
  assert.ok(diskWf.includes('jni-exports-armeabi-v7a.txt'));
  assert.ok(diskWf.includes('distinctFromArm64'));
  assert.ok(diskWf.includes('runtime-verification-report.json'));
});

test('Real Floating Windows fix wires Android Multi-Window, explicit SYSTEM_ALERT_WINDOW overlay service, MIUI compatibility, and non-forced floating defaults', () => {
  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.content.includes('android.permission.SYSTEM_ALERT_WINDOW'));
  assert.ok(manifest.content.includes('android:name=".overlay.FloatingDesktopOverlayService"'));
  assert.ok(manifest.content.includes('android:resizeableActivity="true"'));
  assert.ok(manifest.content.includes('android:screenOrientation="landscape"'));

  const overlayService = findSourceFileByPath('app/src/main/java/com/nexora/desktop/overlay/FloatingDesktopOverlayService.kt')!;
  assert.ok(overlayService.content.includes('TYPE_APPLICATION_OVERLAY'));
  assert.ok(overlayService.content.includes('Settings.canDrawOverlays(this)'));
  assert.ok(overlayService.content.includes('FLAG_NOT_FOCUSABLE'));
  assert.ok(overlayService.content.includes('windowManager?.removeView(view)'));

  const compat = findSourceFileByPath('core/system/src/main/java/com/nexora/system/apps/AndroidWindowCompatibility.kt')!;
  assert.ok(compat.content.includes('isMiuiOrHyperOs()'));
  assert.ok(compat.content.includes('FEATURE_FREEFORM_WINDOW_MANAGEMENT'));
  assert.ok(compat.content.includes('Settings.ACTION_MANAGE_OVERLAY_PERMISSION'));
  assert.ok(compat.content.includes('freeformReliable = freeformDeclared && !miui'));

  const launcher = findSourceFileByPath('core/system/src/main/java/com/nexora/system/apps/AndroidAppLauncher.kt')!;
  assert.ok(!launcher.content.includes('FLAG_ACTIVITY_LAUNCH_ADJACENT'), 'AndroidAppLauncher tidak boleh memaksa split-screen via FLAG_ACTIVITY_LAUNCH_ADJACENT');
  assert.ok(launcher.content.includes('compat.isMiuiOrHyperOs()'));

  const mainActivity = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainActivity.content.includes('onMultiWindowModeChanged'));
  assert.ok(mainActivity.content.includes('onConfigurationChanged'));
  assert.ok(mainActivity.content.includes('nexora:android-window-state'));
  assert.ok(mainActivity.content.includes('nexora:back-pressed'));
  assert.ok(mainActivity.content.includes('FloatingDesktopOverlayService'));
  assert.ok(mainActivity.content.includes('AndroidWindowCompatibility'));

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const method of [
    'canDrawOverlays()',
    'openOverlayPermissionSettings()',
    'startFloatingOverlay()',
    'stopFloatingOverlay()',
    'isFloatingOverlayRunning()',
    'isInMultiWindowMode()',
    'getDisplayScale()',
    'setDisplayScale(scale: Float)',
    'getWindowCapabilitiesJson()',
  ]) {
    assert.ok(bridge.content.includes(method), `NexoraWebViewBridge wajib memiliki ${method}`);
  }

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('com.nexora.desktop.overlay.FloatingDesktopOverlayService'));
  assert.ok(proguard.content.includes('com.nexora.system.apps.AndroidWindowCompatibility'));

  const wmEngine = findSourceFileByPath('core/windowmanager/src/main/java/com/nexora/windowmanager/WindowManagerEngine.kt')!;
  assert.ok(!wmEngine.content.includes('snapZone = if (isPortrait) SnapZone.MAXIMIZED else SnapZone.NONE'));
  assert.ok(wmEngine.content.includes('snapZone = SnapZone.NONE'));
});

test('BuiltInRuntimeRepository secondary constructor uses only top-level helpers and never touches <this>, runCatching, or companion members', () => {
  const repo = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt')!;
  const ctorMatch = repo.content.match(/constructor\(context:\s*Context\)\s*:\s*this\([\s\S]*?\n {4}\)/);
  assert.ok(ctorMatch, 'BuiltInRuntimeRepository.kt must keep constructor(context: Context) : this(...)');
  assert.ok(!ctorMatch[0].includes('runCatching'), 'constructor delegation must not call runCatching');
  assert.ok(!ctorMatch[0].includes('{'), 'constructor delegation must not contain lambdas');
  assert.ok(!ctorMatch[0].includes('this.'), 'constructor delegation must not reference this');
  assert.ok(!ctorMatch[0].includes('RUNTIME_DIR_NAME'), 'constructor delegation must not reference companion constants');
  assert.ok(ctorMatch[0].includes('resolveBuiltInRuntimeRootDir(context)'));
  assert.ok(ctorMatch[0].includes('createBuiltInAssetOpener(context)'));
  assert.ok(repo.content.includes('private fun resolveBuiltInRuntimeRootDir(context: Context): File'));
  assert.ok(repo.content.includes('private fun createBuiltInAssetOpener(context: Context): (String) -> InputStream?'));
  assert.ok(repo.content.includes('catch (ignored: Exception)'), 'Use named catch parameter for broad Kotlin compatibility');
  for (const symbol of [
    'CATALOG_ASSET_NAME',
    'INSTALLED_MARKER_NAME',
    'loadBuiltInCatalog',
    'openBundledAsset',
    'isBundledInAssets',
    'writeInstalledMarker',
    'readInstalledMarker',
    'storageUsedBytes',
    'org.json.JSONObject',
  ]) {
    assert.ok(repo.content.includes(symbol), `BuiltInRuntimeRepository.kt must preserve ${symbol}`);
  }
});

test('GitHub Actions workflows isolate Gradle cache keys to prevent ReserveCacheError collisions', async () => {
  const fs = await import('node:fs');
  const expectedContexts = new Set<string>();
  const workflows = [
    { path: '.github/workflows/nexora-android-build.yml', context: 'nexora-android-build', readOnly: "${{ github.ref != 'refs/heads/main' }}" },
    { path: '.github/workflows/nexora-quality-check.yml', context: 'nexora-quality-check', readOnly: "${{ github.ref != 'refs/heads/main' }}" },
    { path: '.github/workflows/nexora-release.yml', context: 'nexora-release', readOnly: "${{ github.ref != 'refs/heads/main' }}" },
    { path: '.github/workflows/nexora-runtime-build.yml', context: 'nexora-runtime-build', readOnly: "${{ github.ref != 'refs/heads/main' }}" },
  ];
  for (const wf of workflows) {
    const content = fs.readFileSync(wf.path, 'utf8');
    const embedded = findSourceFileByPath(wf.path)!;
    assert.equal(embedded.content, content, `${wf.path} must stay byte-for-byte synced with buildAndCiFiles.ts`);
    assert.ok(content.includes(`workflow-job-context: "${wf.context}"`), `${wf.path} must set unique workflow-job-context`);
    assert.ok(content.includes(`cache-read-only: ${wf.readOnly}`), `${wf.path} must configure cache-read-only`);
    assert.ok(!expectedContexts.has(wf.context), `Duplicate workflow-job-context: ${wf.context}`);
    expectedContexts.add(wf.context);
  }
  const runtimeWf = fs.readFileSync('.github/workflows/nexora-runtime-build.yml', 'utf8');
  assert.ok(runtimeWf.includes(':runtime:builtin:compileDebugKotlin'));
  assert.ok(runtimeWf.includes(':runtime:builtin:compileReleaseKotlin'));
  assert.ok(runtimeWf.includes(':runtime:builtin:testDebugUnitTest'));
  assert.ok(runtimeWf.includes(':runtime:builtin:testReleaseUnitTest'));
});

test('runtime:builtin uses real org.json in JVM unit tests and writes marker before atomic swap', () => {
  const catalog = findSourceFileByPath('gradle/libs.versions.toml')!;
  assert.ok(catalog.content.includes('org-json = { group = "org.json", name = "json"'));

  const builtinGradle = findSourceFileByPath('runtime/builtin/build.gradle.kts')!;
  assert.ok(builtinGradle.content.includes('testImplementation(libs.org.json)'));
  assert.ok(!builtinGradle.content.includes('implementation(libs.org.json)'), 'Must not duplicate org.json in Android runtime APK classpath');
  assert.ok(catalog.content.includes('apache-commons-compress = { group = "org.apache.commons", name = "commons-compress", version.ref = "commonsCompress" }'));
  assert.ok(catalog.content.includes('tukaani-xz = { group = "org.tukaani", name = "xz", version.ref = "tukaaniXz" }'));
  assert.ok(builtinGradle.content.includes('implementation(libs.apache.commons.compress)'));
  assert.ok(builtinGradle.content.includes('implementation(libs.tukaani.xz)'));

  const integrityMgr = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeIntegrityManager.kt')!;
  assert.ok(integrityMgr.content.includes('XZCompressorInputStream'));
  assert.ok(integrityMgr.content.includes('TarArchiveInputStream'));
  assert.ok(integrityMgr.content.includes('TarArchiveEntry'));
  assert.ok(integrityMgr.content.includes('tis.getNextEntry()'));
  assert.ok(integrityMgr.content.includes('fun extractTarXzSafely('));
  assert.ok(integrityMgr.content.includes('fun isXzArchive('));

  assert.ok(integrityMgr.content.includes('fun isElfArm64('));
  assert.ok(integrityMgr.content.includes('fun isElfArm32('));
  assert.ok(integrityMgr.content.includes('fun isElfForAbi('));

  const pm = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimePackageManager.kt')!;
  assert.ok(pm.content.includes('if (spec.androidAbi !in ALLOWED_COMPONENT_ABIS)'), 'RuntimePackageManager must reject unsupported ABI metadata before staging');
  assert.ok(pm.content.includes('val ALLOWED_COMPONENT_ABIS = setOf("arm64-v8a", "armeabi-v7a", "x64+x32-pe-dll")'));
  assert.ok(pm.content.includes('integrityManager.extractTarXzSafely('), 'RuntimePackageManager must extract .tar.xz archives natively');
  const markerIdx = pm.content.search(/repository\.writeInstalledMarkerToDir\(\s+stagingExtractDir,/);
  const swapIdx = pm.content.indexOf('commitAtomically(stagingExtractDir, targetDir, backupDir)');
  assert.ok(markerIdx !== -1 && swapIdx !== -1 && markerIdx < swapIdx, 'Integrity marker must be written to stagingExtractDir BEFORE commitAtomically');

  const bootstrapperFile = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt')!;
  assert.ok(bootstrapperFile.content.includes('isExtractionFailure -> BuiltInEngineState.INSTALLATION_FAILED'));
  assert.ok(bootstrapperFile.content.includes('manifestFetcher: ((String) -> Result<BuiltInRuntimeCatalogDocument>)? = null'));
  assert.ok(bootstrapperFile.content.includes('if (required.isEmpty())'));
  assert.ok(bootstrapperFile.content.includes('if (missingIds.isNotEmpty())'));

  const repo = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt')!;
  assert.ok(repo.content.includes('fun writeInstalledMarkerToDir(targetDir: File, marker: InstalledComponentMarker)'));

  const unitTest = findSourceFileByPath('runtime/builtin/src/test/java/com/nexora/runtime/builtin/BuiltInRuntimeEngineTest.kt')!;
  assert.ok(unitTest.content.includes('manifestFetcher = {'));
  assert.ok(unitTest.content.includes('atomicInstallerRejectsX86_32BitElfBinary'));
  assert.ok(unitTest.content.includes('badChecksumSpec'));
  assert.ok(unitTest.content.includes('wrongAbiSpec'));
});

test('Built-in Windows Engine wires WindowsExeLauncher, armeabi-v7a alternatives, low-RAM tuning, real progress, and native WebView bridge', async () => {
  const launcher = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/WindowsExeLauncher.kt')!;
  assert.ok(launcher, 'WindowsExeLauncher.kt must exist');
  assert.ok(launcher.content.includes('inspectPeGuestArchBytes'));
  assert.ok(launcher.content.includes('healthChecker.runChecks'));
  assert.ok(launcher.content.includes('ProcessBuilder'));
  assert.ok(launcher.content.includes('ExeLaunchResult.Blocked'));

  const compat = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCompatibilityManager.kt')!;
  assert.ok(compat.content.includes('armeabi-v7a'));
  assert.ok(compat.content.includes('computeLowMemoryTuning'));
  assert.ok(compat.content.includes('DXVK_NUM_COMPILER_THREADS'));
  assert.ok(compat.content.includes('alternatives'));
  assert.ok(
    compat.content.includes('const val VULKAN_1_1 = (1 shl 22) or (1 shl 12)'),
    'RuntimeCompatibilityManager must declare VULKAN_1_1 using VK_MAKE_API_VERSION(0, 1, 1, 0) bit encoding'
  );
  assert.ok(
    compat.content.includes('const val VULKAN_1_3 = (1 shl 22) or (3 shl 12)'),
    'RuntimeCompatibilityManager must declare VULKAN_1_3 using VK_MAKE_API_VERSION(0, 1, 3, 0) bit encoding'
  );

  const bootstrapper = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt')!;
  assert.ok(!bootstrapper.content.includes('progressPercent = 50'), 'RuntimeBootstrapper must never report hardcoded 50% progress');
  assert.ok(bootstrapper.content.includes('fun setSnapshotListener('));
  assert.ok(bootstrapper.content.includes('fun validateInstalled('));
  assert.ok(bootstrapper.content.includes('fun toJsonString()'));

  const container = findSourceFileByPath('app/src/main/java/com/nexora/desktop/di/NexoraContainer.kt')!;
  assert.ok(container.content.includes('val windowsExeLauncher: WindowsExeLauncher'));

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const method of [
    'getRuntimeDeviceReportJson',
    'getRuntimeSnapshotJson',
    'installBuiltInRuntime',
    'repairBuiltInRuntime',
    'updateBuiltInRuntime',
    'uninstallBuiltInRuntime',
    'validateBuiltInRuntime',
    'launchWindowsExe',
  ]) {
    assert.ok(bridge.content.includes(`fun ${method}(`), `NexoraWebViewBridge must expose ${method}`);
  }

  const mainActivity = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainActivity.content.includes('nexora:runtime-state'));
  assert.ok(mainActivity.content.includes('JSONObject.quote(snapshotJson)'));
  assert.ok(mainActivity.content.includes('setSnapshotListener(null)'));
  assert.ok(mainActivity.content.includes('runtimeExecutor.shutdownNow()'));
  assert.ok(!mainActivity.content.includes('\u0000'), 'MainActivity.kt must not contain raw NUL bytes');
  assert.ok(mainActivity.content.includes("'\\u0000'"));

  const unitTest = findSourceFileByPath('runtime/builtin/src/test/java/com/nexora/runtime/builtin/BuiltInRuntimeEngineTest.kt')!;
  assert.ok(unitTest.content.includes('armeabiV7aDeviceIsRejectedWithAlternatives'));
  assert.ok(unitTest.content.includes('lowMemoryDeviceEnablesConservativeRuntimeTuning'));
  assert.ok(unitTest.content.includes('windowsExeLauncherInspectsPeAndBlocksWhenRuntimeMissing'));
  for (const match of unitTest.content.matchAll(/RuntimeCompatibilityManager\.([A-Z][A-Z0-9_]+)/g)) {
    const constName = match[1];
    assert.ok(
      new RegExp(`const\\s+val\\s+${constName}\\b`).test(compat.content),
      `BuiltInRuntimeEngineTest references RuntimeCompatibilityManager.${constName} which is not declared`
    );
  }

  const fs = await import('node:fs');
  const runtimeUi = fs.readFileSync('src/components/apps/RuntimeManagerApp.tsx', 'utf8');
  assert.ok(!runtimeUi.includes('setProgressPercent(50)'), 'RuntimeManagerApp must never hardcode 50% progress');
  assert.ok(runtimeUi.includes('nexora:runtime-state'));
  assert.ok(runtimeUi.includes('installBuiltInRuntime'));
  assert.ok(runtimeUi.includes('validateBuiltInRuntime'));
});

test('Real runtime component verification enforces ELF dynamic checks, manifest validation, 6 separated tests, and hardened CI gate', async () => {
  const fs = await import('node:fs');

  const integrity = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeIntegrityManager.kt')!;
  assert.ok(integrity.content.includes('fun isPlausibleSha256('));
  assert.ok(integrity.content.includes('fun inspectElf64Dynamic('));
  assert.ok(integrity.content.includes('DT_NEEDED'));
  assert.ok(integrity.content.includes('PT_INTERP'));

  const pm = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimePackageManager.kt')!;
  assert.ok(pm.content.includes('fun fetchOfficialManifest('));
  assert.ok(
    pm.content.includes('val expectedHash: String = spec.verifiedSha256') &&
      pm.content.includes('takeIf { integrityManager.isPlausibleSha256(it) }'),
    'RuntimePackageManager must declare expectedHash as explicit non-null String via takeIf + Elvis early return'
  );
  assert.ok(!pm.content.includes('!!'), 'RuntimePackageManager must not use non-null assertion (!!)');
  assert.ok(!integrity.content.includes('!!'), 'RuntimeIntegrityManager must not use non-null assertion (!!)');
  assert.ok(pm.content.includes('} finally {\n            stagingArchive.delete()'), 'RuntimePackageManager must clean staging in finally block');

  const unitTest = findSourceFileByPath('runtime/builtin/src/test/java/com/nexora/runtime/builtin/BuiltInRuntimeEngineTest.kt')!;
  for (const fn of [
    'atomicInstallerRejectsInvalidElfHeaderAndCleansStaging',
    'atomicInstallerRejectsCorruptArchiveAndCleansStaging',
    'runtimeCatalogRejectsMissingOrMalformedManifestJson',
    'atomicInstallerCleansPartialExtractionAndPreservesPreviousRuntime',
  ]) {
    assert.ok(unitTest.content.includes(`fun ${fn}(`), `BuiltInRuntimeEngineTest must include ${fn}`);
  }
  assert.ok(unitTest.content.includes('placeholderChecksumSpec'));

  const bootstrapper = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt')!;
  assert.ok(bootstrapper.content.includes('DOWNLOADING'));
  assert.ok(bootstrapper.content.includes('VERIFIED'));
  assert.ok(bootstrapper.content.includes('failedComponentIds'));

  const tester = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeComponentTester.kt')!;
  for (const id of [
    'wine_executable',
    'box64_execution',
    'mesa_driver_init',
    'vulkan_capability',
    'opengles_capability',
    'runtime_integration',
  ]) {
    assert.ok(tester.content.includes(`"${id}"`), `RuntimeComponentTester must run ${id}`);
  }

  const wf = fs.readFileSync('.github/workflows/nexora-runtime-build.yml', 'utf8');
  assert.equal(findSourceFileByPath('.github/workflows/nexora-runtime-build.yml')!.content, wf);
  assert.ok(wf.includes('"$READELF" -d "$SO_COPY"'));
  assert.ok(wf.includes('"$READELF" -l "$SO_COPY"'));
  assert.ok(wf.includes('runtime-manifest-arm64.json'));
  assert.ok(wf.includes('nexora-runtime-native-arm64.tar.gz'));
  assert.ok(wf.includes('sha256sum -c'));
});

test('Persistent installation restoration uses atomic writes, SharedPreferences backup, cached manifest, and single-component repair', () => {
  const repo = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt')!;
  assert.ok(repo.content.includes('private fun writeTextAtomically('), 'BuiltInRuntimeRepository must write state atomically');
  assert.ok(repo.content.includes('fun loadBestCatalog('), 'BuiltInRuntimeRepository must prefer cached verified manifest');
  assert.ok(repo.content.includes('nexora_runtime_installation'), 'BuiltInRuntimeRepository must mirror state to SharedPreferences');
  assert.ok(repo.content.includes('fun loadPersistedInstallationState('), 'BuiltInRuntimeRepository must parse full persisted installation state');
  assert.ok(
    !repo.content.includes('walkBottomDown'),
    'BuiltInRuntimeRepository must not call nonexistent walkBottomDown()'
  );
  assert.ok(
    repo.content.includes('staging.walkBottomUp()'),
    'BuiltInRuntimeRepository.clearTemporaryCache must use Kotlin stdlib walkBottomUp()'
  );
  assert.ok(
    repo.content.includes('if (f == staging) return@forEach'),
    'BuiltInRuntimeRepository.clearTemporaryCache must not delete the .staging parent directory'
  );

  const bootstrapper = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt')!;
  assert.ok(bootstrapper.content.includes('fun primeFromPersistedMetadata('), 'RuntimeBootstrapper must hydrate synchronously from verified persisted files');
  assert.ok(bootstrapper.content.includes('fun restoreOnStartup('), 'RuntimeBootstrapper must restore offline on cold start');
  assert.ok(bootstrapper.content.includes('fun repairSingleComponent('), 'RuntimeBootstrapper must support single-component repair');
  assert.ok(bootstrapper.content.includes('repository.loadBestCatalog()'), 'RuntimeBootstrapper must read cached verified manifest');

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  assert.ok(bridge.content.includes('fun downloadComponentRuntime('), 'NexoraWebViewBridge must expose downloadComponentRuntime');

  const mainActivity = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainActivity.content.includes('primeFromPersistedMetadata()'), 'MainActivity must hydrate snapshot before WebView loads');
  assert.ok(mainActivity.content.includes('scheduleRuntimeOperation("restore")'), 'MainActivity must trigger restoreOnStartup in onCreate');
  assert.ok(mainActivity.content.includes('scheduleRuntimeComponentRepair('), 'MainActivity must wire single-component repair');

  const unitTest = findSourceFileByPath('runtime/builtin/src/test/java/com/nexora/runtime/builtin/BuiltInRuntimeEngineTest.kt')!;
  assert.ok(unitTest.content.includes('import org.junit.Assert.assertNotNull'), 'BuiltInRuntimeEngineTest must import assertNotNull');
  assert.ok(unitTest.content.includes('fun restoreOnStartupRestoresReadyStateFromPersistedFilesWithoutNetwork('));
  assert.ok(unitTest.content.includes('fun restoreOnStartupDetectsSingleMissingComponentAndRepairsWithoutWipingHealthyOnes('));
  assert.ok(
    !/BuiltInRuntimeRepository\([^){}]*\)[ \t]*\{/.test(unitTest.content),
    'BuiltInRuntimeEngineTest must pass assetOpener by named argument instead of trailing lambda (last param is backupPrefs: SharedPreferences?)'
  );
});

test('real browser engine isolates untrusted web content, enforces strict SSL, and replaces portal homepage', () => {
  const engine = findSourceFileByPath('app/src/main/java/com/nexora/desktop/browser/NexoraBrowserEngine.kt');
  assert.ok(engine, 'NexoraBrowserEngine.kt must exist in Android project sources');
  assert.ok(
    !engine.content.includes('addJavascriptInterface('),
    'External guest WebViews MUST NOT expose addJavascriptInterface'
  );
  const engineCodeOnly = engine.content
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
  assert.ok(
    engineCodeOnly.includes('handler.cancel()') && !engineCodeOnly.includes('handler.proceed('),
    'SSL errors must strictly cancel and never proceed'
  );
  assert.ok(engine.content.includes('DownloadManager'), 'Downloads must use Android DownloadManager');
  assert.ok(engine.content.includes('onShowCustomView'), 'Fullscreen video must be supported');
  assert.ok(engine.content.includes('onShowFileChooser'), 'SAF file upload must be supported');
  assert.ok(engine.content.includes('onReceivedIcon'), 'WebView favicon callback must be supported');
  assert.ok(engine.content.includes('onCreateWindow'), 'Popup and target=_blank handling must be supported');
  assert.ok(engine.content.includes('onPermissionRequest'), 'Website permission approval dialog must be supported');
  assert.ok(engine.content.includes('onGeolocationPermissionsShowPrompt'), 'Geolocation permission approval dialog must be supported');
  assert.ok(engine.content.includes('doUpdateVisitedHistory'), 'SPA history/URL updates must sync to address bar');
  assert.ok(engine.content.includes('hasLoadedInitialUrl'), 'syncViewport must guard against redirect reload loops');
  assert.ok(engine.content.includes('allowFileAccess = false'), 'Local file access must be disabled');
  assert.ok(engine.content.includes('setAcceptThirdPartyCookies(webView, false)'), 'Third-party cookies must be blocked');
  assert.ok(engine.content.includes('MIXED_CONTENT_NEVER_ALLOW'), 'Mixed HTTP/HTTPS content must be blocked');

  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(
    manifest.content.includes('android.permission.INTERNET'),
    'AndroidManifest must declare INTERNET permission for WebView browsing'
  );
  assert.ok(
    !manifest.content.includes('WRITE_EXTERNAL_STORAGE'),
    'Android 10+ DownloadManager must not request WRITE_EXTERNAL_STORAGE'
  );

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'isNativeBrowserSupported',
    'browserSyncViewport',
    'browserNavigate',
    'browserBack',
    'browserForward',
    'browserReload',
    'browserStop',
    'browserCloseTab',
    'browserHideAll',
    'browserSetZoom',
    'browserSetDesktopMode',
    'browserSetCookiesEnabled',
    'browserClearData',
    'browserGetDownloadsJson',
    'browserStartDownload',
    'browserOpenDownload',
    'browserCancelDownload',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge must expose ${fn}`);
  }

  const mainActivity = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainActivity.content.includes('NexoraBrowserEngine'));
  assert.ok(mainActivity.content.includes('dispatchBrowserEvent'));
  assert.ok(mainActivity.content.includes('isFullscreenVideoActive()'));

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('com.nexora.desktop.browser.**'));

  const browserAppSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/apps/BrowserApp.tsx'), 'utf8');
  assert.ok(
    !browserAppSrc.includes('nexora://portal/home'),
    'BrowserApp.tsx must no longer reference the old nexora://portal/home homepage'
  );
  assert.ok(
    !/<iframe\b/i.test(browserAppSrc),
    'BrowserApp.tsx must NOT use <iframe> as a browsing engine'
  );
  assert.ok(
    !browserAppSrc.includes('Mode Web Preview: situs dengan header X-Frame-Options'),
    'BrowserApp.tsx must remove the old X-Frame-Options preview banner'
  );
  assert.ok(
    !browserAppSrc.includes('Buka Langsung'),
    'BrowserApp.tsx must remove the old Buka Langsung iframe workaround button'
  );
  assert.ok(browserAppSrc.includes('BROWSER_NEWTAB_URL'));
  assert.ok(browserAppSrc.includes('BROWSER_DOCS_URL'));
  assert.ok(browserAppSrc.includes('newTabRequested'));
  assert.ok(browserAppSrc.includes('faviconChanged'));
  assert.ok(browserAppSrc.includes('nexora:back-pressed'));
});

test('universal Android floating windows engine uses official PackageManager visibility without QUERY_ALL_PACKAGES or hardcoded games', () => {
  const catalog = findSourceFileByPath('core/system/src/main/java/com/nexora/system/apps/UniversalAppCatalog.kt');
  const engine = findSourceFileByPath('core/system/src/main/java/com/nexora/system/apps/UniversalFloatingWindowEngine.kt');
  assert.ok(catalog, 'UniversalAppCatalog.kt must exist');
  assert.ok(engine, 'UniversalFloatingWindowEngine.kt must exist');

  assert.ok(catalog.content.includes('Intent.ACTION_MAIN'));
  assert.ok(catalog.content.includes('Intent.CATEGORY_LAUNCHER'));
  assert.ok(!/free\s*fire/i.test(catalog.content), 'UniversalAppCatalog must not hardcode Free Fire');
  assert.ok(!engine.content.includes('FLAG_ACTIVITY_LAUNCH_ADJACENT'));
  assert.ok(!engine.content.includes('AccessibilityService'));

  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  const manifestCodeOnly = manifest.content.replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!manifestCodeOnly.includes('QUERY_ALL_PACKAGES'), 'Must use <queries><intent> instead of QUERY_ALL_PACKAGES');
  assert.ok(manifestCodeOnly.includes('android.intent.action.MAIN'));
  assert.ok(manifestCodeOnly.includes('android.intent.category.LAUNCHER'));

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'getInstalledAndroidAppsJson',
    'launchAndroidAppWithOptions',
    'getAndroidFloatingSessionsJson',
    'updateAndroidFloatingSession',
    'openAndroidAppSettings',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge must expose ${fn}`);
  }

  const desktopAppsSrc = fs.readFileSync(path.join(process.cwd(), 'src/data/desktopApps.ts'), 'utf8');
  const startMenuSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/StartMenu.tsx'), 'utf8');
  assert.ok(!/free\s*fire|com\.dts\.freefireth/i.test(desktopAppsSrc), 'Desktop apps must not add Free Fire');
  assert.ok(!/free\s*fire|com\.dts\.freefireth/i.test(startMenuSrc), 'Start Menu must not add Free Fire');
});

test('Windows EXE/MSI/BAT/CMD installation system wires Wine/Box64 backend, bridge cancellation, and File Explorer modal', async () => {
  const launcher = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/WindowsExeLauncher.kt')!;
  assert.ok(launcher, 'WindowsExeLauncher.kt must exist');
  for (const token of [
    'enum class WindowsPackageKind',
    'MSI_INSTALLER',
    'EXE_INSTALLER',
    'EXE_PORTABLE',
    'BATCH_SCRIPT',
    'CMD_SCRIPT',
    'msiexec',
    'installOrRunPackage',
    'cancelInstall',
    'cancelAllInstalls',
    'WindowsInstallOutcome',
  ]) {
    assert.ok(launcher.content.includes(token), `WindowsExeLauncher.kt must include ${token}`);
  }
  assert.ok(launcher.content.includes('[\\s._-]'), 'Kotlin regex must contain literal \\s escape (not stripped)');

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'launchWindowsExe',
    'inspectWindowsPackageJson',
    'installWindowsPackageJson',
    'cancelWindowsInstall',
    'getInstalledWindowsAppsJson',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge must expose ${fn}`);
  }

  const mainActivity = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainActivity.content.includes('resolveSafeWindowsPackageFile'));
  assert.ok(mainActivity.content.includes('ext == "msi"'));
  assert.ok(mainActivity.content.includes('ext == "bat"'));
  assert.ok(mainActivity.content.includes('ext == "cmd"'));
  assert.ok(mainActivity.content.includes('cancelAllInstalls()'));
  assert.ok(!mainActivity.content.includes('\u0000'), 'MainActivity.kt must not contain raw NUL bytes');

  const unitTest = findSourceFileByPath('runtime/builtin/src/test/java/com/nexora/runtime/builtin/BuiltInRuntimeEngineTest.kt')!;
  assert.ok(unitTest.content.includes('windowsExeLauncherDetectsMsiScriptsPortableAndInstallerPackages'));

  const fs = await import('node:fs');
  const safSrc = fs.readFileSync('src/components/apps/SafExplorerTab.tsx', 'utf8');
  const utilSrc = fs.readFileSync('src/components/apps/SystemUtilitiesApps.tsx', 'utf8');
  const modalSrc = fs.readFileSync('src/components/apps/WindowsInstallerModal.tsx', 'utf8');
  assert.ok(safSrc.includes('WindowsInstallerModal'));
  assert.ok(safSrc.includes('isWindowsExecutableFileName'));
  assert.ok(utilSrc.includes('WindowsInstallerModal'));
  assert.ok(modalSrc.includes('cancelWindowsPackageExecution'));
  assert.ok(!modalSrc.includes('dangerouslySetInnerHTML'));
});

test('Debug & Release APK startup crash guards, R8 fullMode ProGuard rules, ABI packaging, and CI signing warnings are enforced', () => {
  const appKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/NexoraApplication.kt')!;
  const handlerIdx = appKt.content.indexOf('Thread.setDefaultUncaughtExceptionHandler');
  const containerIdx = appKt.content.indexOf('DefaultNexoraContainer(this)');
  assert.ok(handlerIdx > 0 && containerIdx > handlerIdx, 'UncaughtExceptionHandler wajib dipasang SEBELUM DefaultNexoraContainer(this)');
  assert.ok(appKt.content.includes('nexora_last_crash.txt'), 'NexoraApplication wajib menyimpan laporan crash ke disk');
  assert.ok(appKt.content.includes('fun hasContainer(): Boolean'), 'NexoraApplication wajib menyediakan guard hasContainer()');
  assert.ok(appKt.content.includes('[STARTUP] app_onCreate_start'), 'NexoraApplication wajib mencatat startup trace');
  assert.ok(appKt.content.includes('catch (t: Throwable)'), 'Inisialisasi DI wajib menangkap Throwable agar error startup tercatat');

  const mainKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  for (const sym of [
    'private fun safeContainer()',
    'override fun onRenderProcessGone(',
    'override fun onReceivedHttpError(',
    '[STARTUP] activity_onCreate_start',
    '[STARTUP] webview_created_ok',
    '[STARTUP] webview_create_failed',
    '[STARTUP] webview_ready',
    'createDesktopWebView()',
    'includeCrashReport = true',
    'Salin Log',
    'Hapus Log Crash',
  ]) {
    assert.ok(mainKt.content.includes(sym), `MainActivity.kt wajib memiliki ${sym}`);
  }
  assert.ok(!mainKt.content.includes('(application as? NexoraApplication)?.container'), 'MainActivity tidak boleh mengakses lateinit container tanpa safeContainer()');
  assert.ok(!mainKt.content.includes('\u0000'), 'MainActivity.kt must not contain raw NUL bytes');

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  for (const rule of [
    'SourceFile,LineNumberTable',
    '-renamesourcefileattribute SourceFile',
    'com.nexora.desktop.NexoraApplication',
    'com.nexora.desktop.MainActivity',
    'com.nexora.desktop.overlay.FloatingDesktopOverlayService',
    'com.nexora.desktop.gaming.GamepadOverlayService',
    'com.nexora.system.apk.PackageInstallResultReceiver',
    'com.nexora.desktop.di.**',
    'com.nexora.data.**',
    'androidx.room.**',
    'androidx.sqlite.**',
    'androidx.datastore.**',
    'com.nexora.system.gaming.**',
    'com.nexora.system.launcher.**',
    'com.nexora.system.logging.**',
    'com.nexora.system.perf.**',
    'org.json.**',
    'org.apache.commons.compress.**',
    'org.tukaani.xz.**',
  ]) {
    assert.ok(proguard.content.includes(rule), `app/proguard-rules.pro wajib menyertakan ${rule}`);
  }

  const appGradle = findSourceFileByPath('app/build.gradle.kts')!;
  assert.ok(appGradle.content.includes('useLegacyPackaging = false'), 'app/build.gradle.kts wajib mengatur jniLibs.useLegacyPackaging = false');
  assert.ok(appGradle.content.includes('NEXORA WARNING: Release APK dibangun TANPA signingConfig'), 'app/build.gradle.kts wajib memberi peringatan bila Release unsigned');

  const buildCi = findSourceFileByPath('.github/workflows/nexora-android-build.yml')!;
  const releaseCi = findSourceFileByPath('.github/workflows/nexora-release.yml')!;
  assert.ok(buildCi.content.includes('::warning title=Unsigned Release APK::'));
  assert.ok(buildCi.content.includes('release-r8-mapping.txt'));
  assert.ok(buildCi.content.includes('runtime-arm64.json'));
  assert.ok(buildCi.content.includes('Release installable on Android:'));
  assert.ok(releaseCi.content.includes('::warning title=Unsigned Release APK::'));
  assert.ok(releaseCi.content.includes('release-r8-mapping.txt'));
  assert.ok(releaseCi.content.includes('Installable on Android:'));
});

test('All Kotlin source files import org.json types they reference unqualified and release signing validates all env vars', () => {
  const pm = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimePackageManager.kt')!;
  assert.ok(pm.content.includes('import org.json.JSONObject'), 'RuntimePackageManager.kt must import org.json.JSONObject');
  assert.ok(pm.content.includes('import org.json.JSONArray'), 'RuntimePackageManager.kt must import org.json.JSONArray');

  for (const file of ALL_ANDROID_SOURCE_FILES) {
    if (!file.path.endsWith('.kt')) continue;
    const stripped = file.content
      .replace(/"""[\s\S]*?"""/g, '""')
      .replace(/\/\/.*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/"(?:\\.|[^"\\])*"/g, '""');
    for (const sym of ['JSONObject', 'JSONArray']) {
      const hasImport =
        file.content.includes(`import org.json.${sym}`) ||
        file.content.includes('import org.json.*');
      if (hasImport) continue;
      const unqualified = stripped.replace(new RegExp(`[\\w.]+\\.${sym}\\b`, 'g'), '');
      assert.ok(
        !new RegExp(`(?<![\\w.])${sym}(?![\\w])`).test(unqualified),
        `${file.path} uses unqualified ${sym} without importing org.json.${sym}`
      );
    }
  }

  const appGradle = findSourceFileByPath('app/build.gradle.kts')!;
  for (const token of [
    'NEXORA_KEYSTORE_PATH',
    'NEXORA_KEYSTORE_PASSWORD',
    'NEXORA_KEY_ALIAS',
    'NEXORA_KEY_PASSWORD',
    'ksFile.isFile',
    'enableV1Signing = true',
    'enableV2Signing = true',
  ]) {
    assert.ok(appGradle.content.includes(token), `app/build.gradle.kts must check ${token}`);
  }
});

test('Android SAF file access permission fix enforces ACTION_OPEN_DOCUMENT, ContentResolver staging, storage checks, and zero excessive permissions', async () => {
  const safKt = findSourceFileByPath('core/system/src/main/java/com/nexora/system/files/SafFileManager.kt')!;
  for (const sym of [
    'ACTION_OPEN_DOCUMENT',
    'ACTION_OPEN_DOCUMENT_TREE',
    'takePersistableReadPermission',
    'OpenableColumns',
    'StatFs',
    'stageDocumentToInternal',
    'cleanupStaleStagedFiles',
    'sanitizeAndShortenFileName',
    'findFileByNameInPersistedTrees',
    'FileNotFoundException',
    'SecurityException',
    'InsufficientStorage',
    'buildOpenWindowsDocumentIntent',
    'extractZipWindowsPackage',
    'EXTRA_INITIAL_URI',
  ]) {
    assert.ok(safKt.content.includes(sym), `SafFileManager.kt must implement ${sym}`);
  }

  const bridgeKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'pickWindowsPackageDocument',
    'pickSafFolderTree',
    'listPersistedSafUrisJson',
    'listSafFolderEntriesJson',
    'stageWindowsPackageJson',
    'startWindowsInstallAsync',
    'cancelSafStaging',
    'releasePersistedSafUri',
    'cleanupStagedWindowsPackages',
  ]) {
    assert.ok(bridgeKt.content.includes(`fun ${fn}(`), `NexoraWebViewBridge.kt must expose ${fn}`);
  }

  const mainKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  for (const sym of [
    'safDocumentLauncher',
    'safTreeLauncher',
    'nexora:saf-file-event',
    'nexora:saf-folder-event',
    'nexora:windows-install-event',
    'activeStagingCancels',
    'windows_staged',
    'stageWindowsPackageInternal',
    'cleanupStaleStagedFiles',
    'buildOpenWindowsDocumentIntent',
    'extractZipWindowsPackage',
  ]) {
    assert.ok(mainKt.content.includes(sym), `MainActivity.kt must include ${sym}`);
  }
  const resolveStart = mainKt.content.indexOf('private fun resolveSafeWindowsPackageFile(');
  assert.ok(resolveStart > 0, 'MainActivity.kt must define resolveSafeWindowsPackageFile');
  const resolveBlock = mainKt.content.slice(resolveStart, resolveStart + 4200);
  assert.ok(
    !resolveBlock.includes('getExternalStorageDirectory'),
    'resolveSafeWindowsPackageFile must not rely on Environment.getExternalStorageDirectory()'
  );
  assert.ok(
    !resolveBlock.includes('getExternalStoragePublicDirectory'),
    'resolveSafeWindowsPackageFile must not rely on Environment.getExternalStoragePublicDirectory()'
  );

  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(!manifest.content.includes('WRITE_EXTERNAL_STORAGE'), 'Manifest must not request WRITE_EXTERNAL_STORAGE');
  assert.ok(!manifest.content.includes('MANAGE_EXTERNAL_STORAGE'), 'Manifest must NOT declare MANAGE_EXTERNAL_STORAGE');
  assert.ok(!manifest.content.includes('tools:ignore="ScopedStorage"'), 'Manifest must NOT suppress ScopedStorage warnings');
  assert.equal(
    findSourceFileByPath('core/system/src/main/java/com/nexora/system/files/AllFilesStorageManager.kt'),
    undefined,
    'AllFilesStorageManager.kt must be removed'
  );
  for (const file of ALL_ANDROID_SOURCE_FILES) {
    if (file.path.endsWith('nexora-quality-check.yml')) continue;
    assert.ok(
      !file.content.includes('Environment.isExternalStorageManager'),
      `${file.path} must not call Environment.isExternalStorageManager()`
    );
    assert.ok(
      !file.content.includes('ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION'),
      `${file.path} must not reference ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION`
    );
    assert.ok(
      !file.content.includes('ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION'),
      `${file.path} must not reference ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION`
    );
    if (file.path.endsWith('.xml') || file.path.endsWith('.kt') || file.path.endsWith('.java')) {
      assert.ok(
        !file.content.includes('android.permission.MANAGE_EXTERNAL_STORAGE'),
        `${file.path} must not reference android.permission.MANAGE_EXTERNAL_STORAGE`
      );
    }
  }

  const launcherKt = findSourceFileByPath('runtime/builtin/src/main/java/com/nexora/runtime/builtin/WindowsExeLauncher.kt')!;
  assert.ok(launcherKt.content.includes('INSUFFICIENT_STORAGE'));
  assert.ok(launcherKt.content.includes('SecurityException'));
  assert.ok(launcherKt.content.includes('FileNotFoundException'));
  assert.ok(launcherKt.content.includes('onLogLine: ((String) -> Unit)? = null'));
  assert.ok(launcherKt.content.includes('nexora-wine-log-'));

  const fs = await import('node:fs');
  const safTabSrc = fs.readFileSync('src/components/apps/SafExplorerTab.tsx', 'utf8');
  const modalSrc = fs.readFileSync('src/components/apps/WindowsInstallerModal.tsx', 'utf8');
  const panelsSrc = fs.readFileSync('src/components/apps/runtime/InstallerPanels.tsx', 'utf8');

  for (const label of ['Pilih File', 'Buka Folder', 'Coba Lagi', 'Tutup']) {
    assert.ok(safTabSrc.includes(label), `SafExplorerTab.tsx must include button "${label}"`);
    assert.ok(modalSrc.includes(label), `WindowsInstallerModal.tsx must include button "${label}"`);
    assert.ok(panelsSrc.includes(label), `InstallerPanels.tsx must include button "${label}"`);
  }
  for (const msg of [
    'File berhasil dipilih.',
    'Sedang membaca file.',
    'Sedang menyalin file.',
    'File siap dibuka.',
    'Akses file ditolak.',
  ]) {
    assert.ok(
      modalSrc.includes(msg) || safTabSrc.includes(msg),
      `UI must surface required status message "${msg}"`
    );
  }
});

test('all Kotlin source files pass strict comment/string/delimiter lexer audit (prevents premature KDoc close like "*/*")', () => {
  for (const file of ALL_ANDROID_SOURCE_FILES) {
    if (!file.path.endsWith('.kt')) continue;
    const code = file.content;
    let i = 0;
    let line = 1;
    let blockDepth = 0;
    let blockStartLine = 0;
    let braceDepth = 0;
    let parenDepth = 0;
    let inLineComment = false;
    let inString = false;
    let inRawString = false;
    let inChar = false;

    while (i < code.length) {
      const ch = code[i];
      const next = code[i + 1];
      const next2 = code[i + 2];

      if (inLineComment) {
        if (ch === '\n') {
          inLineComment = false;
          line++;
        }
        i++;
        continue;
      }

      if (blockDepth > 0) {
        if (ch === '/' && next === '*') {
          assert.fail(
            `${file.path}:${line}: nested "/*" inside block comment opened at line ${blockStartLine}`
          );
        }
        if (ch === '*' && next === '/') {
          blockDepth--;
          i += 2;
          continue;
        }
        if (ch === '\n') line++;
        i++;
        continue;
      }

      if (inRawString) {
        if (ch === '"' && next === '"' && next2 === '"') {
          inRawString = false;
          i += 3;
          continue;
        }
        if (ch === '\n') line++;
        i++;
        continue;
      }

      if (inString) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === '"') {
          inString = false;
          i++;
          continue;
        }
        if (ch === '\n') {
          assert.fail(`${file.path}:${line}: unclosed string literal`);
        }
        i++;
        continue;
      }

      if (inChar) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === "'") {
          inChar = false;
          i++;
          continue;
        }
        if (ch === '\n') {
          assert.fail(`${file.path}:${line}: unclosed char literal`);
        }
        i++;
        continue;
      }

      if (ch === '/' && next === '/') {
        inLineComment = true;
        i += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        blockDepth = 1;
        blockStartLine = line;
        i += 2;
        continue;
      }
      if (ch === '"' && next === '"' && next2 === '"') {
        inRawString = true;
        i += 3;
        continue;
      }
      if (ch === '"') {
        inString = true;
        i++;
        continue;
      }
      if (ch === "'") {
        inChar = true;
        i++;
        continue;
      }
      if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth--;
      else if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth--;
      if (ch === '\n') line++;
      i++;
    }

    assert.equal(blockDepth, 0, `${file.path}: unclosed block comment`);
    assert.equal(inRawString, false, `${file.path}: unclosed raw string`);
    assert.equal(inString, false, `${file.path}: unclosed string literal`);
    assert.equal(braceDepth, 0, `${file.path}: unbalanced curly braces (depth=${braceDepth})`);
    assert.equal(parenDepth, 0, `${file.path}: unbalanced parentheses (depth=${parenDepth})`);
  }
});

test('NEXORA Browser forces Linux x86_64 Chrome desktop User-Agent, Client Hints, native MSE player, and >=1280px desktop viewport', async () => {
  const engine = findSourceFileByPath('app/src/main/java/com/nexora/desktop/browser/NexoraBrowserEngine.kt')!;
  assert.ok(
    engine.content.includes('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'),
    'NexoraBrowserEngine.kt must define Chrome Linux x86_64 desktop User-Agent'
  );
  assert.ok(
    !engine.content.includes('addSourceBuffer'),
    'NexoraBrowserEngine.kt must NEVER hook MediaSource.prototype.addSourceBuffer'
  );
  for (const sym of [
    'UserAgentMetadata',
    'WebSettingsCompat.setUserAgentMetadata',
    'Sec-CH-UA-Mobile',
    'Sec-CH-UA-Platform',
    'setPlatform("Linux")',
    'DEFAULT_DESKTOP_VIEWPORT_WIDTH = 1280',
    'useWideViewPort = true',
    'loadWithOverviewMode = true',
    'setInitialScale',
    'injectDesktopViewportScript',
    'rewriteUrlForDesktopMode',
    'floatingWebNavigate',
    'openInChrome',
    'RENDERER_PRIORITY_IMPORTANT',
    'setRendererPriorityPolicy',
    'codecFallbackAttempt',
    'setForceDesktopUserAgent',
    'setDesktopViewportWidth',
    'setDefaultDesktopConfig',
    'defaultDesktopMode',
    'defaultForceDesktopUserAgent',
    'defaultDesktopViewportWidth',
    'onPageCommitVisible',
  ]) {
    assert.ok(engine.content.includes(sym), `NexoraBrowserEngine.kt must include ${sym}`);
  }
  assert.ok(
    !engine.content.includes('addJavascriptInterface('),
    'External WebViews must keep zero addJavascriptInterface exposures'
  );

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'browserSetForceDesktopUserAgent',
    'browserSetDesktopViewportWidth',
    'browserSetDefaultDesktopConfig',
    'floatingWebNavigate',
    'browserOpenInChrome',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge.kt must expose ${fn}`);
  }

  const fs = await import('node:fs');
  const browserUi = fs.readFileSync('src/components/apps/BrowserApp.tsx', 'utf8');
  for (const label of [
    'Desktop Mode (Default)',
    'Mobile Mode',
    'Force Desktop User Agent',
    'Desktop Viewport Width',
    'Page Zoom (50%–200%)',
    'Reload Website',
    'Fullscreen',
  ]) {
    assert.ok(browserUi.includes(label), `BrowserApp.tsx must include setting "${label}"`);
  }
});

test('NEXORA Debug OTA Updater system wires native manager, FileProvider, bridge, nexora-debug-ota.yml workflow, popup, and Settings without GitHub Releases', async () => {
  const otaKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ota/NexoraOtaUpdateManager.kt')!;
  for (const sym of [
    'import org.json.JSONObject',
    'import org.json.JSONArray',
    'ArtProject01-newera/satu-tiga',
    'NEXORA_OTA_PROXY_URL',
    'nexora-debug-ota.yml',
    'version.json',
    'build-info.json',
    'Range',
    'pauseDownload',
    'resumeDownload',
    'cancelDownload',
    'SHA-256',
    'GET_SIGNING_CERTIFICATES',
    'SIGNATURE_MISMATCH',
    'PACKAGE_MISMATCH',
    'INSUFFICIENT_STORAGE',
    'STATUS_FAILURE_ABORTED',
    'canRequestPackageInstalls',
    'FileProvider.getUriForFile',
    'ApkPackageInstallerManager',
  ]) {
    assert.ok(otaKt.content.includes(sym), `NexoraOtaUpdateManager.kt must include ${sym}`);
  }
  assert.ok(!otaKt.content.includes('/releases/latest'), 'NexoraOtaUpdateManager.kt must NOT call /releases/latest');
  assert.ok(!otaKt.content.includes('Belum ada GitHub Release'), 'NexoraOtaUpdateManager.kt must NOT show GitHub Release message');
  assert.ok(!/ghp_[A-Za-z0-9]{10,}/.test(otaKt.content), 'NexoraOtaUpdateManager.kt must NOT hardcode any GitHub PAT');

  const pathsXml = findSourceFileByPath('app/src/main/res/xml/nexora_file_paths.xml')!;
  assert.ok(pathsXml.content.includes('ota_updates/'));

  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.content.includes('android.permission.ACCESS_NETWORK_STATE'));
  assert.ok(manifest.content.includes('androidx.core.content.FileProvider'));
  assert.ok(manifest.content.includes('@xml/nexora_file_paths'));

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'otaGetAppInfoJson',
    'otaGetPrefsJson',
    'otaSavePrefsJson',
    'otaCheckForUpdates',
    'otaStartDownload',
    'otaPauseDownload',
    'otaResumeDownload',
    'otaCancelDownload',
    'otaVerifyAndInstall',
    'otaCanRequestPackageInstalls',
    'otaOpenInstallUnknownAppsSettings',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge.kt must expose ${fn}`);
  }

  const mainKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainKt.content.includes('otaUpdateManager'));
  assert.ok(mainKt.content.includes('nexora:ota-event'));
  assert.ok(mainKt.content.includes('otaUpdateManager?.dispose()'));

  const fs = await import('node:fs');
  const debugWorkflow = fs.readFileSync('.github/workflows/nexora-debug-ota.yml', 'utf8');
  for (const token of [
    'name: NEXORA Debug OTA Build',
    ':app:assembleDebug',
    'NEXORA-debug-arm64.apk',
    'NEXORA-debug-armv7.apk',
    'version.json',
    'build-info.json',
    'actions/upload-artifact@v6',
    'apksigner verify --print-certs',
    'sha256sum',
    'buildNumber',
    'commitSHA',
    'buildDate',
    'supportedABIs',
    'artifactName',
  ]) {
    assert.ok(debugWorkflow.includes(token), `.github/workflows/nexora-debug-ota.yml must include ${token}`);
  }
  assert.ok(!debugWorkflow.includes('assembleRelease'), 'NEXORA Debug OTA Build must NOT run assembleRelease');
  assert.ok(!debugWorkflow.includes('action-gh-release'), 'NEXORA Debug OTA Build must NOT create GitHub Releases');
  assert.ok(!debugWorkflow.includes('continue-on-error'), 'NEXORA Debug OTA Build must NOT hide errors with continue-on-error');
  const idxGen = debugWorkflow.indexOf('- name: Generate Android project & install dependencies');
  const idxVerify = debugWorkflow.indexOf('- name: VERIFY GENERATED NATIVE SOURCE');
  const idxWeb = debugWorkflow.indexOf('- name: Build NEXORA Desktop web assets');
  const idxPolicy = debugWorkflow.indexOf('- name: Verify dual-ABI policy before Debug build');
  const idxArm64 = debugWorkflow.indexOf('- name: Compile native C++20 — ARM64 (arm64-v8a)');
  const idxArmv7 = debugWorkflow.indexOf('- name: Compile native C++20 — ARMv7 (armeabi-v7a)');
  const idxDebug = debugWorkflow.indexOf('- name: Assemble Debug APKs (arm64-v8a & armeabi-v7a)');
  const idxApkVerify = debugWorkflow.indexOf('- name: Verify Debug APKs (ABI, native libs,');
  assert.ok(
    idxGen > -1 && idxGen < idxVerify && idxVerify < idxWeb && idxWeb < idxPolicy && idxPolicy < idxArm64 && idxArm64 < idxArmv7 && idxArmv7 < idxDebug && idxDebug < idxApkVerify,
    'nexora-debug-ota.yml must follow exact order: generate -> verify generated C++ -> web build -> policy -> ARM64 -> ARMv7 -> assembleDebug -> verify APKs'
  );
  assert.ok(debugWorkflow.includes('libnexora_native.so'));
  assert.ok(debugWorkflow.includes('GITHUB_STEP_SUMMARY'));

  const synced = findSourceFileByPath('.github/workflows/nexora-debug-ota.yml');
  assert.ok(synced, 'buildAndCiFiles.ts must include .github/workflows/nexora-debug-ota.yml');
  assert.equal(synced.content, debugWorkflow, 'buildAndCiFiles.ts must stay byte-for-byte synced with .github/workflows/nexora-debug-ota.yml');

  const modalUi = fs.readFileSync('src/components/OtaUpdateModal.tsx', 'utf8');
  for (const label of [
    'Current Version',
    'Latest Debug Version',
    'Build Number',
    'Build Date',
    'APK Size',
    'Device ABI',
    'Download Progress',
    'Check Again',
    'Download Debug Update',
    'Later',
    'Debug Build belum tersedia',
  ]) {
    assert.ok(modalUi.includes(label), `OtaUpdateModal.tsx must include "${label}"`);
  }
  assert.ok(!modalUi.includes('GitHub Releases'), 'OtaUpdateModal.tsx must NOT reference GitHub Releases');

  const settingsUi = fs.readFileSync('src/components/apps/settings/DevicesAndAccountPanels.tsx', 'utf8');
  for (const label of [
    'NEXORA Update',
    'Current Version',
    'Last Checked',
    'Auto Check Updates',
    'Update Channel',
    'Stable',
    'Beta',
    'Check for Updates',
    'View Changelog',
    'GitHub Actions Artifacts',
  ]) {
    assert.ok(settingsUi.includes(label), `DevicesAndAccountPanels.tsx must include "${label}"`);
  }
});

test('NEXORA X-GAME integrates native PackageManager game detection, overlay permission guard, bridge methods, and honest UI', async () => {
  const manager = findSourceFileByPath('core/system/src/main/java/com/nexora/system/gaming/NexoraXGameManager.kt');
  assert.ok(manager, 'NexoraXGameManager.kt must exist');
  assert.ok(manager.content.includes('ApplicationInfo.CATEGORY_GAME'));
  assert.ok(manager.content.includes('org.json.JSONObject'));
  assert.ok(manager.content.includes('org.json.JSONArray'));
  assert.ok(!manager.content.includes('android.permission.QUERY_ALL_PACKAGES'));
  assert.ok(manager.content.includes('FEATURE_VULKAN_HARDWARE_LEVEL'));
  assert.ok(manager.content.includes('ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS'));

  const overlay = findSourceFileByPath('app/src/main/java/com/nexora/desktop/gaming/XGameAssistantOverlayService.kt');
  assert.ok(overlay, 'XGameAssistantOverlayService.kt must exist');
  assert.ok(overlay.content.includes('Settings.canDrawOverlays(this)'));
  assert.ok(overlay.content.includes('TYPE_APPLICATION_OVERLAY'));

  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.content.includes('android:name=".gaming.XGameAssistantOverlayService"'));
  assert.ok(!/uses-permission[^>]*QUERY_ALL_PACKAGES/.test(manifest.content));

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('com.nexora.desktop.gaming.XGameAssistantOverlayService'));

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'xgameGetInstalledGamesJson',
    'xgameGetExtendedTelemetryJson',
    'xgameSetOverlayEnabled',
    'xgameIsOverlayRunning',
    'xgameSetMediaVolumePercent',
    'xgameSetWindowBrightnessPercent',
    'xgameGetDndAccessStatus',
    'xgameMeasureNetworkLatencyJson',
    'xgameReturnToNexora',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge must expose ${fn}`);
  }

  const mainKt = findSourceFileByPath('app/src/main/java/com/nexora/desktop/MainActivity.kt')!;
  assert.ok(mainKt.content.includes('xgameManager = NexoraXGameManager(this)'));
  assert.ok(mainKt.content.includes('XGameAssistantOverlayService.start'));
  assert.ok(mainKt.content.includes('xgameManager = null'));

  const fs = await import('node:fs');
  const appUi = fs.readFileSync('src/components/apps/GameBoosterApp.tsx', 'utf8');
  for (const token of [
    'NEXORA',
    'X-GAME',
    'Play Smooth. Win More.',
    'Game Library',
    'Recently Played',
    'Performance Mode',
    'Quick Tools',
    'Gaming Statistics',
    'Aktifkan Mode',
    'Network Monitor',
    'Gaming Assistant',
  ]) {
    assert.ok(appUi.includes(token), `GameBoosterApp.tsx must include "${token}"`);
  }
  assert.ok(!appUi.includes('Upgrade Pro'), 'Must not include fake Upgrade Pro paywall');
  assert.ok(!appUi.includes('NEXORA Premium'), 'Must not include fake NEXORA Premium paywall');
});

test('Stage 22: NEXORA KEYMAPPER native engine, Room DB, opt-in AccessibilityService, OverlayManager, bridge, and UI', async () => {
  const requiredNativeFiles = [
    'core/system/src/main/java/com/nexora/system/keymapper/InputDeviceManager.kt',
    'core/system/src/main/java/com/nexora/system/keymapper/KeyboardEventManager.kt',
    'core/system/src/main/java/com/nexora/system/keymapper/MouseEventManager.kt',
    'core/system/src/main/java/com/nexora/system/keymapper/KeyMappingEngine.kt',
    'core/data/src/main/java/com/nexora/data/keymapper/MappingDatabase.kt',
    'core/system/src/main/java/com/nexora/system/keymapper/GameProfileManager.kt',
    'app/src/main/java/com/nexora/desktop/keymapper/TouchMappingService.kt',
    'app/src/main/java/com/nexora/desktop/keymapper/OverlayManager.kt',
    'app/src/main/java/com/nexora/desktop/keymapper/KeymapperActivity.kt',
    'app/src/main/res/xml/keymapper_accessibility_service.xml',
  ];

  for (const path of requiredNativeFiles) {
    assert.ok(findSourceFileByPath(path), `Missing keymapper native file: ${path}`);
  }

  const a11yXml = findSourceFileByPath('app/src/main/res/xml/keymapper_accessibility_service.xml')!;
  assert.ok(a11yXml.content.includes('android:canRetrieveWindowContent="false"'));
  assert.ok(a11yXml.content.includes('android:canPerformGestures="true"'));

  const touchSvc = findSourceFileByPath('app/src/main/java/com/nexora/desktop/keymapper/TouchMappingService.kt')!;
  assert.ok(touchSvc.content.includes('AccessibilityService'));
  assert.ok(touchSvc.content.includes('dispatchGesture'));
  assert.ok(touchSvc.content.includes('emergencyDisable'));

  const overlayMgr = findSourceFileByPath('app/src/main/java/com/nexora/desktop/keymapper/OverlayManager.kt')!;
  assert.ok(overlayMgr.content.includes('Settings.canDrawOverlays'));
  assert.ok(overlayMgr.content.includes('TYPE_APPLICATION_OVERLAY'));

  const mappingDb = findSourceFileByPath('core/data/src/main/java/com/nexora/data/keymapper/MappingDatabase.kt')!;
  assert.ok(mappingDb.content.includes('nexora_keymapper.db'));
  assert.ok(mappingDb.content.includes('@Database'));

  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.content.includes('android:name=".keymapper.KeymapperActivity"'));
  assert.ok(manifest.content.includes('android:name=".keymapper.TouchMappingService"'));
  assert.ok(manifest.content.includes('android:name=".keymapper.OverlayManager"'));
  assert.ok(manifest.content.includes('android.permission.BIND_ACCESSIBILITY_SERVICE'));
  assert.ok(!/uses-permission[^>]*QUERY_ALL_PACKAGES/.test(manifest.content));

  // Verify every @style/ resource referenced in AndroidManifest.xml is defined in themes.xml
  const themesXml = findSourceFileByPath('app/src/main/res/values/themes.xml')!;
  const styleRefs = [...manifest.content.matchAll(/@style\/([A-Za-z0-9_.]+)/g)].map((m) => m[1]);
  assert.ok(styleRefs.includes('Theme.NexoraDesktop'), 'AndroidManifest.xml references Theme.NexoraDesktop');
  for (const styleName of styleRefs) {
    assert.ok(
      themesXml.content.includes(`name="${styleName}"`),
      `themes.xml must define style "${styleName}" referenced by AndroidManifest.xml`
    );
  }
  assert.ok(
    themesXml.content.includes('<style name="Theme.NexoraDesktop" parent="Theme.NEXORA" />'),
    'Theme.NexoraDesktop must inherit from Theme.NEXORA without duplicating theme attributes'
  );

  // Verify InputDeviceManager avoids !! and unsafe nullable receiver calls on inputManager
  const inputMgr = findSourceFileByPath('core/system/src/main/java/com/nexora/system/keymapper/InputDeviceManager.kt')!;
  assert.ok(!inputMgr.content.includes('!!'), 'InputDeviceManager must not use non-null assertion (!!)');
  assert.ok(
    inputMgr.content.includes('val manager = inputManager ?: return'),
    'InputDeviceManager.startListening must narrow inputManager into a local non-null val'
  );
  assert.ok(
    inputMgr.content.includes('inputManager?.let { manager ->'),
    'InputDeviceManager.stopListening must safely access nullable inputManager'
  );
  assert.ok(inputMgr.content.includes('unregisterInputDeviceListener(this)'));
  assert.ok(inputMgr.content.includes('SOURCE_KEYBOARD'));
  assert.ok(inputMgr.content.includes('SOURCE_MOUSE'));
  assert.ok(inputMgr.content.includes('SOURCE_GAMEPAD'));

  // Verify app/build.gradle.kts only warns about unsigned release when a Release task is requested
  const appGradle = findSourceFileByPath('app/build.gradle.kts')!;
  assert.ok(
    appGradle.content.includes('isReleaseTaskRequested'),
    'app/build.gradle.kts must gate unsigned release warning to Release tasks'
  );

  // Verify NexoraBrowserEngine passes non-null UserAgentMetadata to WebSettingsCompat.setUserAgentMetadata
  const browserEngine = findSourceFileByPath('app/src/main/java/com/nexora/desktop/browser/NexoraBrowserEngine.kt')!;
  assert.ok(
    browserEngine.content.includes('val metadata: UserAgentMetadata = if (useDesktop)'),
    'NexoraBrowserEngine must type UserAgentMetadata as non-null for AndroidX WebKit 1.12.1'
  );
  assert.ok(
    browserEngine.content.includes('UserAgentMetadata.Builder().build()'),
    'NexoraBrowserEngine must use non-null UserAgentMetadata.Builder().build() fallback when desktop mode is off'
  );
  assert.ok(
    browserEngine.content.includes('WebSettingsCompat.setUserAgentMetadata(session.webView.settings, metadata)')
  );

  // Verify SafFileExplorerPane handles SafResult.InsufficientStorage exhaustively across all when blocks
  const safPane = findSourceFileByPath('app/src/main/java/com/nexora/desktop/ui/SafFileExplorerPane.kt')!;
  const storageBranches = safPane.content.match(/is SafResult\.InsufficientStorage ->/g) ?? [];
  assert.ok(
    storageBranches.length >= 3,
    `SafFileExplorerPane must handle SafResult.InsufficientStorage in all 3 SafResult when blocks (found ${storageBranches.length})`
  );
  assert.ok(safPane.content.includes('is SafResult.PermissionDenied ->'));
  assert.ok(safPane.content.includes('is SafResult.NotFound ->'));
  assert.ok(safPane.content.includes('is SafResult.Success ->'));
  assert.ok(safPane.content.includes('Pilih Lokasi Lain'));

  // Verify :core:system owns ACCESS_NETWORK_STATE in its library manifest and NexoraXGameManager handles permissions cleanly
  const sysManifest = findSourceFileByPath('core/system/src/main/AndroidManifest.xml');
  assert.ok(sysManifest, 'core/system/src/main/AndroidManifest.xml must exist for :core:system lint');
  assert.ok(
    sysManifest!.content.includes('android.permission.ACCESS_NETWORK_STATE'),
    ':core:system manifest must declare android.permission.ACCESS_NETWORK_STATE'
  );
  assert.ok(
    manifest.content.includes('android.permission.ACCESS_NETWORK_STATE'),
    ':app manifest must retain android.permission.ACCESS_NETWORK_STATE after merge'
  );
  const xgameMgr = findSourceFileByPath('core/system/src/main/java/com/nexora/system/gaming/NexoraXGameManager.kt')!;
  assert.ok(
    xgameMgr.content.includes('Manifest.permission.ACCESS_NETWORK_STATE'),
    'NexoraXGameManager must check ACCESS_NETWORK_STATE before querying ConnectivityManager'
  );
  assert.ok(
    xgameMgr.content.includes('catch (sec: SecurityException)'),
    'NexoraXGameManager must catch SecurityException explicitly'
  );
  assert.ok(
    !xgameMgr.content.includes('SuppressLint("MissingPermission")'),
    'NexoraXGameManager must not suppress MissingPermission lint instead of fixing the permission'
  );
  assert.ok(xgameMgr.content.includes('cm?.activeNetwork'));
  assert.ok(xgameMgr.content.includes('var netType = "Offline"'));

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('com.nexora.desktop.keymapper.**'));
  assert.ok(proguard.content.includes('com.nexora.system.keymapper.**'));
  assert.ok(proguard.content.includes('com.nexora.data.keymapper.**'));

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'keymapperGetInputDevicesJson',
    'keymapperGetProfilesJson',
    'keymapperSaveProfilesJson',
    'keymapperUpsertProfileJson',
    'keymapperDeleteProfile',
    'keymapperGetActiveProfileId',
    'keymapperSetActiveProfileId',
    'keymapperIsAccessibilityEnabled',
    'keymapperOpenAccessibilitySettings',
    'keymapperSetArmed',
    'keymapperEmergencyStop',
    'keymapperSetOverlayEnabled',
    'keymapperIsOverlayRunning',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge must expose ${fn}`);
  }

  const fs = await import('node:fs');
  const keymapperUi = fs.readFileSync('src/components/apps/KeymapperApp.tsx', 'utf8');
  for (const token of [
    'NEXORA',
    'KEYMAPPER',
    'Key Mapping Tools',
    'Quick Presets',
    'Game Settings',
    'Save Profile',
    'Waiting for Key...',
    'Apply Changes',
  ]) {
    assert.ok(keymapperUi.includes(token), `KeymapperApp.tsx must include "${token}"`);
  }
});

test('Stage 23: NEXORA Integrated PSP Emulator native bridge, config, save manager, PspEmulatorActivity, CI workflow, GPL-2.0 notices, and UI', async () => {
  const requiredNativeFiles = [
    'core/system/src/main/java/com/nexora/system/pshub/PspNativeBridge.kt',
    'core/system/src/main/java/com/nexora/system/pshub/PspEmulatorConfig.kt',
    'core/system/src/main/java/com/nexora/system/pshub/PspSaveManager.kt',
    'core/system/src/main/java/com/nexora/system/pshub/PpssppIntegrationManager.kt',
    'core/system/src/main/java/com/nexora/system/pshub/PspSafGameScanner.kt',
    'core/system/src/main/java/com/nexora/system/pshub/PsHubLibraryStore.kt',
    'app/src/main/java/com/nexora/desktop/psp/PspEmulatorActivity.kt',
    'scripts/build_ppsspp_android.sh',
  ];

  for (const path of requiredNativeFiles) {
    assert.ok(findSourceFileByPath(path), `Missing PS Hub integrated file: ${path}`);
  }

  const nativeBridge = findSourceFileByPath('core/system/src/main/java/com/nexora/system/pshub/PspNativeBridge.kt')!;
  assert.ok(nativeBridge.content.includes('System.loadLibrary(PPSSPP_NATIVE_LIB)'));
  assert.ok(nativeBridge.content.includes('Process.is64Bit()'));
  assert.ok(nativeBridge.content.includes('GPL-2.0-or-later'));
  assert.ok(nativeBridge.content.includes('https://github.com/hrydgard/ppsspp'));

  const ppssppMgr = findSourceFileByPath('core/system/src/main/java/com/nexora/system/pshub/PpssppIntegrationManager.kt')!;
  assert.ok(ppssppMgr.content.includes('com.nexora.desktop.psp.PspEmulatorActivity'));
  assert.ok(ppssppMgr.content.includes('FLAG_GRANT_READ_URI_PERMISSION'));
  assert.ok(!ppssppMgr.content.includes('org.ppsspp.ppssppgold'), 'Must not launch external PPSSPP Gold app via Intent');

  const saveMgr = findSourceFileByPath('core/system/src/main/java/com/nexora/system/pshub/PspSaveManager.kt')!;
  assert.ok(saveMgr.content.includes('PPSSPP_STATE'));
  assert.ok(saveMgr.content.includes('SAVEDATA'));
  assert.ok(saveMgr.content.includes('backupToSafUri'));
  assert.ok(saveMgr.content.includes('restoreFromSafUri'));
  assert.ok(saveMgr.content.includes('path traversal'));

  const scanner = findSourceFileByPath('core/system/src/main/java/com/nexora/system/pshub/PspSafGameScanner.kt')!;
  assert.ok(scanner.content.includes('DocumentsContract'));
  assert.ok(scanner.content.includes('takePersistableUriPermission'));
  assert.ok(!scanner.content.includes('"/storage/emulated/0/"'));

  const manifest = findSourceFileByPath('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.content.includes('android:name=".psp.PspEmulatorActivity"'));
  assert.ok(!manifest.content.includes('android:name="org.ppsspp.ppsspp"'), 'Must not depend on external org.ppsspp.ppsspp package');
  assert.ok(!/uses-permission[^>]*QUERY_ALL_PACKAGES/.test(manifest.content));

  const proguard = findSourceFileByPath('app/proguard-rules.pro')!;
  assert.ok(proguard.content.includes('com.nexora.system.pshub.**'));
  assert.ok(proguard.content.includes('com.nexora.desktop.psp.**'));
  assert.ok(proguard.content.includes('org.ppsspp.ppsspp.**'));

  const notices = findSourceFileByPath('THIRD_PARTY_NOTICES.md')!;
  assert.ok(notices.content.includes('GPL-2.0-or-later'));
  assert.ok(notices.content.includes('https://github.com/hrydgard/ppsspp'));

  const bridge = findSourceFileByPath('app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt')!;
  for (const fn of [
    'pshubGetPpssppStatusJson',
    'pshubRetryCoreInitJson',
    'pshubLaunchGameUriJson',
    'pshubOpenOfficialInstall',
    'pshubOpenPpssppSettings',
    'pshubOpenSafFolderPicker',
    'pshubRescanLastFolder',
    'pshubGetLibraryJson',
    'pshubSaveLibraryJson',
    'pshubGetSettingsJson',
    'pshubSaveSettingsJson',
    'pshubApplyPresetJson',
    'pshubGetControllerProfileJson',
    'pshubSaveControllerProfileJson',
    'pshubGetSaveOverviewJson',
    'pshubDeleteSaveState',
    'pshubRequestBackupSaf',
    'pshubRequestRestoreSaf',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `NexoraWebViewBridge must expose ${fn}`);
  }

  const pspJni = findSourceFileByPath('core/native/src/main/cpp/nexora_psp_jni.cpp');
  const gpuProbe = findSourceFileByPath('core/native/src/main/cpp/gpu_probe.cpp');
  assert.ok(pspJni, 'Missing core/native/src/main/cpp/nexora_psp_jni.cpp');
  assert.ok(gpuProbe, 'Missing core/native/src/main/cpp/gpu_probe.cpp');

  for (const cppFile of [pspJni!, gpuProbe!]) {
    assert.ok(
      cppFile.content.includes("out.push_back('\\\\');\n                out.push_back('\"');"),
      `${cppFile.path} must use unambiguous out.push_back() for escaped double quotes`
    );
    assert.ok(
      cppFile.content.includes("out.push_back('\\\\');\n                out.push_back('\\\\');"),
      `${cppFile.path} must use unambiguous out.push_back() for escaped backslashes`
    );
    for (const esc of ['\\b', '\\f', '\\n', '\\r', '\\t', '\\u%04x']) {
      assert.ok(cppFile.content.includes(esc), `${cppFile.path} jsonEscape() must handle ${esc}`);
    }
    assert.ok(
      cppFile.content.includes('out.push_back(static_cast<char>(c));'),
      `${cppFile.path} must preserve UTF-8 bytes verbatim in jsonEscape()`
    );
  }
  for (const src of ALL_ANDROID_SOURCE_FILES) {
    if (!/\.(cpp|c|h|hpp)$/.test(src.path)) continue;
    for (const forbidden of ['out += "\\"";', 'out += "\\\\"";', 'out += "\\\\\\"";', 'out += "\\\\";']) {
      assert.ok(!src.content.includes(forbidden), `${src.path} must not contain unsafe ${forbidden}`);
    }
  }
  assert.ok(pspJni!.content.includes('using AxisFn = jboolean'), 'AxisFn must return jboolean matching NativeApp.axis');
  assert.ok(pspJni!.content.includes('#include <cctype>'), 'nexora_psp_jni.cpp must include <cctype> for std::tolower');

  const fs = await import('node:fs');
  const os = await import('node:os');
  const pathMod = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const tmpDir = fs.mkdtempSync(pathMod.join(os.tmpdir(), 'nexora-json-escape-'));
  try {
    // Materialize generated C/C++ sources to disk and validate the actual generated files.
    for (const src of ALL_ANDROID_SOURCE_FILES) {
      if (src.path.startsWith('core/native/src/main/cpp/')) {
        const dest = pathMod.join(tmpDir, src.path);
        fs.mkdirSync(pathMod.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, src.content, 'utf8');
      }
    }
    const expectedCases = [
      'simple ascii',
      'quote: "hello"',
      'backslash: C:\\path\\to\\game.iso',
      'newline:\nline2\r\nline3\ttab',
      'bs:\b ff:\f',
      'ctrl:\x01\x02\x0b\x1f end',
      '\x00nul',
      'mixed: "foo\\bar"\n\t\r\b\f',
      'unicode: café 日本語 🎮',
    ];
    const cppLiterals = expectedCases.map((s) => {
      const buf = Buffer.from(s, 'utf8');
      const hex = Array.from(buf).map((b) => `\\x${b.toString(16).padStart(2, '0')}`).join('');
      return `std::string("${hex}", ${buf.length})`;
    });
    for (const cppFile of [pspJni!, gpuProbe!]) {
      const generatedPath = pathMod.join(tmpDir, cppFile.path);
      const diskContent = fs.readFileSync(generatedPath, 'utf8');
      assert.equal(diskContent, cppFile.content, `Generated ${cppFile.path} on disk must match source-of-truth`);
      const match = diskContent.match(/std::string jsonEscape\(const std::string& input\)\s*\{[\s\S]*?\n\}/);
      assert.ok(match, `Could not extract jsonEscape() from generated ${cppFile.path}`);
      const harness = pathMod.join(tmpDir, 'test_escape.cpp');
      const binary = pathMod.join(tmpDir, 'test_escape');
      fs.writeFileSync(
        harness,
        `#include <cstdio>\n#include <iostream>\n#include <string>\n#include <vector>\n${match![0]}\nint main() {\n  std::vector<std::string> cases = {\n    ${cppLiterals.join(',\n    ')}\n  };\n  for (const auto& c : cases) {\n    std::cout << "\\"" << jsonEscape(c) << "\\"\\n";\n  }\n  return 0;\n}\n`,
        'utf8'
      );
      execFileSync('g++', ['-std=c++20', '-Wall', '-Wextra', '-Werror', harness, '-o', binary], { stdio: 'pipe' });
      const rawOut = execFileSync(binary, { encoding: 'utf8' });
      const outLines = rawOut.trimEnd().split('\n');
      assert.equal(outLines.length, expectedCases.length, `${cppFile.path} case count mismatch`);
      for (let i = 0; i < expectedCases.length; i++) {
        assert.equal(JSON.parse(outLines[i]), expectedCases[i], `${cppFile.path} jsonEscape() case ${i} failed round-trip`);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const pspWfPath = '.github/workflows/nexora-psp-build.yml';
  const diskWf = fs.readFileSync(pspWfPath, 'utf8');
  const embeddedWf = findSourceFileByPath(pspWfPath);
  assert.ok(embeddedWf, `${pspWfPath} must be registered in buildAndCiFiles.ts`);
  assert.equal(embeddedWf!.content, diskWf, `${pspWfPath} must stay byte-for-byte synced with buildAndCiFiles.ts`);
  assert.ok(diskWf.includes('workflow-job-context: "nexora-psp-build"'));
  assert.ok(diskWf.includes('build_ppsspp_android.sh'));
  assert.ok(diskWf.includes('libppsspp_jni.so'));
  assert.ok(diskWf.includes('libnexora_native.so'));
  assert.ok(diskWf.includes('if-no-files-found: error'));
  assert.ok(diskWf.includes('id: json_escape_tests'));
  assert.ok(diskWf.includes('id: native_cmake_arm64'));
  assert.ok(diskWf.includes('id: native_cmake_armv7'));
  assert.ok(diskWf.includes('id: native_checks'));
  assert.ok(diskWf.includes('GITHUB_STEP_SUMMARY'));
  assert.ok(!diskWf.includes('continue-on-error'), 'nexora-psp-build.yml must never hide errors with continue-on-error');
  for (const requiredAsset of ['LICENSE.TXT', 'ppge_atlas.zim', 'ui_atlas.zim', 'compat.ini', 'nexora_ppsspp_manifest.json']) {
    assert.ok(diskWf.includes(requiredAsset), `nexora-psp-build.yml must verify ${requiredAsset} inside APKs`);
  }
  assert.ok(diskWf.includes('REQUIRE_ARM64: "1"'), 'nexora-psp-build.yml must enforce REQUIRE_ARM64=1');

  for (const mainWfPath of ['.github/workflows/nexora-debug-ota.yml', '.github/workflows/nexora-android-build.yml']) {
    const mainDiskWf = fs.readFileSync(mainWfPath, 'utf8');
    const mainEmbeddedWf = findSourceFileByPath(mainWfPath);
    assert.ok(mainEmbeddedWf, `${mainWfPath} must be registered in buildAndCiFiles.ts`);
    assert.equal(mainEmbeddedWf!.content, mainDiskWf, `${mainWfPath} must stay byte-for-byte synced with buildAndCiFiles.ts`);
    assert.ok(mainDiskWf.includes('build_ppsspp_android.sh'), `${mainWfPath} must build official PPSSPP native core`);
    assert.ok(mainDiskWf.includes('REQUIRE_ARM64: "1"'), `${mainWfPath} must enforce REQUIRE_ARM64=1`);
    assert.ok(mainDiskWf.includes('libppsspp_jni.so'), `${mainWfPath} must verify libppsspp_jni.so`);
    for (const requiredAsset of ['LICENSE.TXT', 'ppge_atlas.zim', 'ui_atlas.zim', 'compat.ini', 'nexora_ppsspp_manifest.json']) {
      assert.ok(mainDiskWf.includes(requiredAsset), `${mainWfPath} must verify ${requiredAsset} inside APKs`);
    }
    const clearAssetsIdx = mainDiskWf.indexOf('rm -rf "$PROJECT_DIR/app/src/main/assets"');
    const buildPpssppIdx = mainDiskWf.indexOf('build_ppsspp_android.sh');
    assert.ok(
      clearAssetsIdx !== -1 && buildPpssppIdx > clearAssetsIdx,
      `${mainWfPath} must run build_ppsspp_android.sh AFTER clearing/populating app/src/main/assets`
    );
    assert.ok(
      /verify_apk_arm64\.sh[^\n]*"arm64-v8a"\s+"?true"?/.test(mainDiskWf),
      `${mainWfPath} must invoke verify_apk_arm64.sh with REQUIRE_PSP_CORE=true for arm64-v8a`
    );
  }

  const verifyScript = findSourceFileByPath('scripts/verify_apk_arm64.sh')!;
  for (const requiredAsset of ['LICENSE.TXT', 'ppge_atlas.zim', 'ui_atlas.zim', 'compat.ini', 'nexora_ppsspp_manifest.json']) {
    assert.ok(verifyScript.content.includes(requiredAsset), `verify_apk_arm64.sh must check ${requiredAsset}`);
  }
  assert.ok(verifyScript.content.includes('102400'), 'verify_apk_arm64.sh must reject dummy libppsspp_jni.so < 100KB');
  assert.ok(verifyScript.content.includes('JNI_OnLoad'), 'verify_apk_arm64.sh must check JNI_OnLoad symbol');
  assert.ok(
    verifyScript.content.includes('Java_org_ppsspp_ppsspp_NativeApp_init'),
    'verify_apk_arm64.sh must check Java_org_ppsspp_ppsspp_NativeApp_init symbol'
  );

  const assetsMgr = findSourceFileByPath('core/system/src/main/java/com/nexora/system/pshub/PspAssetsManager.kt');
  assert.ok(assetsMgr, 'Missing PspAssetsManager.kt');
  assert.ok(assetsMgr!.content.includes('ppge_atlas.zim'));
  assert.ok(assetsMgr!.content.includes('ui_atlas.zim'));
  assert.ok(assetsMgr!.content.includes('compat.ini'));

  const nativeBridgeKt = findSourceFileByPath('core/system/src/main/java/com/nexora/system/pshub/PspNativeBridge.kt')!;
  assert.ok(nativeBridgeKt.content.includes('fun retryCoreInitialization('));
  assert.ok(nativeBridgeKt.content.includes('PspAssetsManager.inspectAndExtract('));

  const nativeCoreKt = findSourceFileByPath('core/system/src/main/java/com/nexora/system/pshub/PspNativeCore.kt')!;
  assert.ok(nativeCoreKt.content.includes('fun setNativeLibDir('));
  assert.ok(nativeCoreKt.content.includes('fun retryLoadLibraryJson('));

  const buildScript = findSourceFileByPath('scripts/build_ppsspp_android.sh')!;
  assert.ok(buildScript.content.includes('-DANDROID_STL=c++_static'));
  assert.ok(buildScript.content.includes('nexora_ppsspp_manifest.json'));
  assert.ok(buildScript.content.includes('REQUIRE_ARM64='));

  const hubUi = fs.readFileSync('src/components/apps/PlaystationHubApp.tsx', 'utf8');
  for (const token of [
    'PLAYSTATION HUB',
    'PSP Collection',
    'Game Library',
    'Recently Played',
    'Favorites',
    'Game Scanner',
    'Save Manager',
    'Quick Menu',
    'Controller Tips',
    'PPSSPP',
  ]) {
    assert.ok(hubUi.includes(token), `PlaystationHubApp.tsx must include "${token}"`);
  }
});
