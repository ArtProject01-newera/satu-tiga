import type { SourceFileEntry } from '../types';

export const stage1ExtrasFiles: SourceFileEntry[] = [
  {
    path: 'app/src/main/java/com/nexora/desktop/di/NexoraContainer.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Dependency injection container sederhana berbasis constructor injection (tanpa Hilt/Dagger bloat).',
    content: `package com.nexora.desktop.di

import android.content.Context
import com.nexora.data.NexoraDatabase
import com.nexora.data.NexoraPreferences
import com.nexora.data.repository.DefaultDesktopRepository
import com.nexora.data.repository.DesktopRepository
import com.nexora.runtime.api.CpuTranslationAdapter
import com.nexora.runtime.api.PrefixManagerContract
import com.nexora.runtime.api.RuntimeBackend
import com.nexora.runtime.box64.Box64CompatibilityValidator
import com.nexora.runtime.builtin.BuiltInRuntimeRepository
import com.nexora.runtime.builtin.RuntimeBootstrapper
import com.nexora.runtime.builtin.RuntimeCompatibilityManager
import com.nexora.runtime.builtin.RuntimeComponentTester
import com.nexora.runtime.builtin.RuntimeHealthChecker
import com.nexora.runtime.builtin.RuntimeIntegrityManager
import com.nexora.runtime.builtin.RuntimePackageManager
import com.nexora.runtime.builtin.WindowsExeLauncher
import com.nexora.runtime.wine.RuntimeInstaller
import com.nexora.runtime.wine.WineAndroidAdapter
import com.nexora.runtime.wine.WinePrefixManager
import com.nexora.system.apk.ApkArm64Inspector
import com.nexora.system.apk.ApkPackageInstallerManager
import com.nexora.system.files.SafFileManager
import com.nexora.system.gpu.GpuDetector
import com.nexora.system.info.SystemInfoProvider
import com.nexora.windowmanager.WindowManagerEngine

interface NexoraContainer {
    val database: NexoraDatabase
    val preferences: NexoraPreferences
    val desktopRepository: DesktopRepository
    val windowManager: WindowManagerEngine
    val gpuDetector: GpuDetector
    val systemInfoProvider: SystemInfoProvider
    val safFileManager: SafFileManager
    val apkInstallerManager: ApkPackageInstallerManager
    val apkInspector: ApkArm64Inspector
    val wineBackend: RuntimeBackend
    val box64Validator: CpuTranslationAdapter
    val prefixManager: PrefixManagerContract
    val runtimeInstaller: RuntimeInstaller
    val builtInRuntimeRepository: BuiltInRuntimeRepository
    val runtimeCompatibilityManager: RuntimeCompatibilityManager
    val runtimeIntegrityManager: RuntimeIntegrityManager
    val runtimePackageManager: RuntimePackageManager
    val runtimeHealthChecker: RuntimeHealthChecker
    val runtimeComponentTester: RuntimeComponentTester
    val runtimeBootstrapper: RuntimeBootstrapper
    val windowsExeLauncher: WindowsExeLauncher
}

class DefaultNexoraContainer(context: Context) : NexoraContainer {
    private val appContext = context.applicationContext

    override val database: NexoraDatabase by lazy {
        NexoraDatabase.getInstance(appContext)
    }

    override val preferences: NexoraPreferences by lazy {
        NexoraPreferences(appContext)
    }

    override val desktopRepository: DesktopRepository by lazy {
        DefaultDesktopRepository(database = database, dataStore = preferences)
    }

    override val windowManager: WindowManagerEngine by lazy {
        WindowManagerEngine()
    }

    override val gpuDetector: GpuDetector by lazy {
        GpuDetector()
    }

    override val systemInfoProvider: SystemInfoProvider by lazy {
        SystemInfoProvider(appContext)
    }

    override val safFileManager: SafFileManager by lazy {
        SafFileManager(appContext)
    }

    override val apkInstallerManager: ApkPackageInstallerManager by lazy {
        ApkPackageInstallerManager(appContext)
    }

    override val apkInspector: ApkArm64Inspector by lazy {
        ApkArm64Inspector(appContext)
    }

    override val wineBackend: RuntimeBackend by lazy {
        WineAndroidAdapter(appContext.filesDir)
    }

    override val box64Validator: CpuTranslationAdapter by lazy {
        Box64CompatibilityValidator()
    }

    override val prefixManager: PrefixManagerContract by lazy {
        WinePrefixManager(appContext.filesDir)
    }

    override val runtimeInstaller: RuntimeInstaller by lazy {
        RuntimeInstaller(appContext.filesDir)
    }

    override val builtInRuntimeRepository: BuiltInRuntimeRepository by lazy {
        BuiltInRuntimeRepository(appContext)
    }

    override val runtimeCompatibilityManager: RuntimeCompatibilityManager by lazy {
        RuntimeCompatibilityManager()
    }

    override val runtimeIntegrityManager: RuntimeIntegrityManager by lazy {
        RuntimeIntegrityManager()
    }

    override val runtimePackageManager: RuntimePackageManager by lazy {
        RuntimePackageManager(builtInRuntimeRepository, runtimeIntegrityManager)
    }

    override val runtimeHealthChecker: RuntimeHealthChecker by lazy {
        RuntimeHealthChecker(builtInRuntimeRepository, runtimeIntegrityManager)
    }

    override val runtimeComponentTester: RuntimeComponentTester by lazy {
        RuntimeComponentTester(
            repository = builtInRuntimeRepository,
            integrityManager = runtimeIntegrityManager,
            compatibilityManager = runtimeCompatibilityManager,
            healthChecker = runtimeHealthChecker,
        )
    }

    override val runtimeBootstrapper: RuntimeBootstrapper by lazy {
        RuntimeBootstrapper(
            repository = builtInRuntimeRepository,
            compatibilityManager = runtimeCompatibilityManager,
            packageManager = runtimePackageManager,
            healthChecker = runtimeHealthChecker,
        )
    }

    override val windowsExeLauncher: WindowsExeLauncher by lazy {
        WindowsExeLauncher(
            repository = builtInRuntimeRepository,
            compatibilityManager = runtimeCompatibilityManager,
            healthChecker = runtimeHealthChecker,
        )
    }
}
`,
  },
  {
    path: 'app/src/main/res/values/strings.xml',
    module: ':app',
    language: 'xml',
    description: 'Resource string dasar aplikasi NEXORA.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">NEXORA</string>
    <string name="app_description">Hybrid Android Desktop Environment (ARM64-v8a)</string>
</resources>
`,
  },
  {
    path: 'app/src/main/res/values/colors.xml',
    module: ':app',
    language: 'xml',
    description: 'Palet warna dasar untuk adaptive icon dan window splash Android 10+.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="nexora_deep_navy">#050A1F</color>
    <color name="nexora_slate_950">#0F172A</color>
    <color name="nexora_slate_900">#1E293B</color>
    <color name="nexora_blue_500">#3B82F6</color>
    <color name="nexora_white">#F8FAFC</color>
</resources>
`,
  },
  {
    path: 'app/src/main/res/values/themes.xml',
    module: ':app',
    language: 'xml',
    description: 'Tema Android edge-to-edge (Theme.NEXORA & Theme.NexoraDesktop) kompatibel API 29+ tanpa ActionBar dan tanpa letterbox cutout hitam.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.NEXORA" parent="android:Theme.Material.NoActionBar">
        <item name="android:windowBackground">@color/nexora_deep_navy</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
        <item name="android:enforceStatusBarContrast">false</item>
        <item name="android:enforceNavigationBarContrast">false</item>
    </style>

    <style name="Theme.NexoraDesktop" parent="Theme.NEXORA" />
</resources>
`,
  },
  {
    path: 'app/src/main/res/drawable/ic_launcher_background.xml',
    module: ':app',
    language: 'xml',
    description: 'Background vector adaptive icon NEXORA.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#0F172A"
        android:pathData="M0,0h108v108h-108z" />
</vector>
`,
  },
  {
    path: 'app/src/main/res/drawable/ic_launcher_foreground.xml',
    module: ':app',
    language: 'xml',
    description: 'Foreground vector adaptive icon NEXORA (simbol grid desktop minimalis).',
    content: `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#3B82F6"
        android:pathData="M34,34h18v18h-18z" />
    <path
        android:fillColor="#93C5FD"
        android:pathData="M56,34h18v18h-18z" />
    <path
        android:fillColor="#60A5FA"
        android:pathData="M34,56h18v18h-18z" />
    <path
        android:fillColor="#F8FAFC"
        android:pathData="M56,56h18v18h-18z" />
</vector>
`,
  },
  {
    path: 'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    module: ':app',
    language: 'xml',
    description: 'Adaptive launcher icon untuk Android 10+.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
  },
  {
    path: 'app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml',
    module: ':app',
    language: 'xml',
    description: 'Adaptive round launcher icon untuk Android 10+.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
  },
  {
    path: 'app/src/main/res/xml/network_security_config.xml',
    module: ':app',
    language: 'xml',
    description: 'Menolak seluruh traffic HTTP cleartext untuk keamanan runtime.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
</network-security-config>
`,
  },
  {
    path: 'app/src/main/res/xml/data_extraction_rules.xml',
    module: ':app',
    language: 'xml',
    description: 'Kebijakan ekstraksi data & backup Android 12+ (non-backup untuk runtime privat).',
    content: `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <exclude domain="file" path="runtimes/" />
        <exclude domain="file" path="nexora-runtime-engine/" />
    </cloud-backup>
    <device-transfer>
        <exclude domain="file" path="runtimes/" />
        <exclude domain="file" path="nexora-runtime-engine/" />
    </device-transfer>
</data-extraction-rules>
`,
  },
  {
    path: 'core/native/consumer-rules.pro',
    module: ':core:native',
    language: 'properties',
    description: 'Aturan ProGuard consumer agar JNI entry points tidak dihapus oleh R8.',
    content: `-keep class com.nexora.nativecore.NexoraNativeBridge { *; }
-keepclasseswithmembernames class * {
    native <methods>;
}
`,
  },
  {
    path: 'core/native/src/main/cpp/nexora_native.h',
    module: ':core:native',
    language: 'cpp',
    description: 'Header C++20 bersama untuk modul probing GPU dan deteksi CPU ARM64.',
    content: `#pragma once

#include <cstdint>
#include <string>

namespace nexora {

int32_t probeVulkanInstanceVersion();
bool probeEglAvailability();
std::string detectCpuSummary();
std::string probeGpuDetailsJson();
std::string probeCpuDetailsJson();

} // namespace nexora
`,
  },
  {
    path: 'core/native/src/main/java/com/nexora/nativecore/NativeCapabilityReport.kt',
    module: ':core:native',
    language: 'kotlin',
    description: 'Model hasil probing native yang aman diuji unit test JVM tanpa memuat .so.',
    content: `package com.nexora.nativecore

data class NativeCapabilityReport(
    val cpuSummary: String,
    val vulkanVersionRaw: Int,
    val eglAvailable: Boolean
) {
    val isArm64: Boolean
        get() = cpuSummary.startsWith("arm64-v8a")

    val isArm32: Boolean
        get() = cpuSummary.startsWith("armeabi-v7a")

    val hasVulkan: Boolean
        get() = vulkanVersionRaw > 0
}
`,
  },
  {
    path: 'runtime/api/src/main/java/com/nexora/runtime/api/CpuArchitecture.kt',
    module: ':runtime:api',
    language: 'kotlin',
    description: 'Validator arsitektur ABI untuk host aplikasi dual-ABI (arm64-v8a & armeabi-v7a) serta runtime Windows 64-bit (arm64-v8a only).',
    content: `package com.nexora.runtime.api

object Arm64Policy {
    const val ALLOWED_ABI = "arm64-v8a"
    const val ARM32_ABI = "armeabi-v7a"
    val ALLOWED_APP_ABIS: Set<String> = setOf(ALLOWED_ABI, ARM32_ABI)

    fun isAllowedAbi(abi: String): Boolean = abi.trim().equals(ALLOWED_ABI, ignoreCase = false)

    fun isSupportedAppAbi(abi: String): Boolean = ALLOWED_APP_ABIS.contains(abi.trim())

    fun assertDeviceSupportsArm64(supportedAbis: List<String>): Result<Unit> {
        return if (supportedAbis.any { isAllowedAbi(it) }) {
            Result.success(Unit)
        } else {
            Result.failure(
                UnsupportedOperationException(
                    "Perangkat tidak mendukung ABI wajib '$ALLOWED_ABI' untuk runtime Windows/Box64. Terdeteksi: $supportedAbis"
                )
            )
        }
    }

    fun assertDeviceSupportsAppAbi(supportedAbis: List<String>): Result<Unit> {
        return if (supportedAbis.any { isSupportedAppAbi(it) }) {
            Result.success(Unit)
        } else {
            Result.failure(
                UnsupportedOperationException(
                    "Perangkat tidak mendukung ABI aplikasi ($ALLOWED_ABI / $ARM32_ABI). Terdeteksi: $supportedAbis"
                )
            )
        }
    }
}
`,
  },
  {
    path: 'app/src/androidTest/java/com/nexora/desktop/NexoraShellSmokeTest.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Instrumented smoke test untuk memastikan MainActivity memuat host WebView NEXORA Desktop di Android 10+.',
    content: `package com.nexora.desktop

import android.webkit.WebView
import android.view.View
import android.view.ViewGroup
import androidx.test.ext.junit.rules.ActivityScenarioRule
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class NexoraShellSmokeTest {
    @get:Rule
    val activityRule = ActivityScenarioRule(MainActivity::class.java)

    private fun containsWebView(view: View): Boolean {
        if (view is WebView) return true
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                if (containsWebView(view.getChildAt(i))) return true
            }
        }
        return false
    }

    @Test
    fun mainActivityHostsNexoraDesktopWebView() {
        activityRule.scenario.onActivity { activity ->
            val root = activity.window.decorView
            assertTrue("MainActivity wajib memasang WebView desktop NEXORA", containsWebView(root))
        }
    }
}
`,
  },
  {
    path: 'docs/STAGE1_FOUNDATION.md',
    module: 'docs',
    language: 'markdown',
    description: 'Checklist teknis Stage 1 foundation dan instruksi build assembleDebug.',
    content: `# NEXORA — Stage 1 Foundation Checklist

## Komponen yang Diimplementasikan
- **Multi-module Gradle Kotlin DSL**: \`:app\`, \`:core:ui\`, \`:core:windowmanager\`, \`:core:data\`, \`:core:system\`, \`:core:native\`, \`:runtime:api\`, \`:runtime:wine-adapter\`, \`:runtime:box64-validator\`.
- **Android Target & ABI Gate**: \`minSdk = 29\` (Android 10+), \`targetSdk = 35\`, dual-ABI splits \`arm64-v8a\` & \`armeabi-v7a\` + fatal error CMake untuk ABI lain.
- **Entry Point & Simple DI**: \`NexoraApplication\`, \`DefaultNexoraContainer\` (constructor injection & lazy singletons tanpa Hilt/Dagger), dan \`MainActivity\` edge-to-edge.
- **Native C++20 / JNI / CMake**: \`nexora_native.h\`, \`nexora_native.cpp\`, \`gpu_probe.cpp\`, \`cpu_features.cpp\`, \`consumer-rules.pro\`, dan \`NexoraNativeBridge.kt\`.
- **AndroidManifest & Resources**: Icon adaptif vector, tema \`Theme.NEXORA\`, \`strings.xml\`, \`colors.xml\`, \`network_security_config.xml\` (no cleartext), \`data_extraction_rules.xml\`.
- **Perbaikan Kompatibilitas API 29**: \`PendingIntent.FLAG_MUTABLE\` di-guard untuk \`SDK_INT >= 31\`, dan \`NexoraDesktopShell\` menggunakan \`wineBackend.status().state.name\`.
- **GitHub Actions CI**: Verifikasi ABI \`arm64-v8a\` & \`armeabi-v7a\`, \`verifyNoEmptySourceFiles\`, \`testDebugUnitTest\`, \`:app:assembleDebug\`, dan \`:app:assembleRelease\`.

## Perintah Verifikasi Lokal
\`\`\`bash
gradle verifyAllowedAbiPolicy verifyNoEmptySourceFiles
gradle testDebugUnitTest
gradle :app:assembleDebug
\`\`\`

> Catatan: Repository ini menyertakan \`gradle/wrapper/gradle-wrapper.properties\`. Bila Anda belum men-generate \`gradle-wrapper.jar\` lokal, jalankan \`gradle wrapper --gradle-version 8.10.2\` sekali atau gunakan GitHub Actions yang telah memakai \`gradle/actions/setup-gradle@v4\` dengan \`gradle-version: "8.10.2"\`.
`,
  },
];
