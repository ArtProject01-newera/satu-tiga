import type { SourceFileEntry } from '../types';

export const appAndUiFiles: SourceFileEntry[] = [
  {
    path: 'app/build.gradle.kts',
    module: ':app',
    language: 'gradle',
    description: 'Konfigurasi build aplikasi NEXORA dengan minSdk 29 dan split APK terpisah untuk arm64-v8a dan armeabi-v7a.',
    content: `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.nexora.desktop"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.nexora.desktop"
        minSdk = 29
        targetSdk = 35
        versionCode = 2
        versionName = "0.2.0-desktop"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        val otaProxyUrl = (System.getenv("NEXORA_OTA_PROXY_URL") ?: "")
            .trim()
            .replace("\\\\", "\\\\\\\\")
            .replace("\\"", "\\\\\\"")
        buildConfigField("String", "NEXORA_OTA_PROXY_URL", "\\"$otaProxyUrl\\"")
    }

    // Separate per-ABI APKs with identical package name, versionCode, versionName, and signing.
    // Note: AGP forbids combining defaultConfig.ndk.abiFilters with splits.abi.
    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a")
            isUniversalApk = false
        }
    }

    signingConfigs {
        val ksPath = System.getenv("NEXORA_KEYSTORE_PATH")
        val ksPassword = System.getenv("NEXORA_KEYSTORE_PASSWORD")
        val ksAlias = System.getenv("NEXORA_KEY_ALIAS")
        val ksKeyPassword = System.getenv("NEXORA_KEY_PASSWORD")
        val ksFile = ksPath?.takeIf { it.isNotBlank() }?.let(::file)
        if (
            ksFile != null &&
            ksFile.isFile &&
            !ksPassword.isNullOrBlank() &&
            !ksAlias.isNullOrBlank() &&
            !ksKeyPassword.isNullOrBlank()
        ) {
            create("release") {
                storeFile = ksFile
                storePassword = ksPassword
                keyAlias = ksAlias
                keyPassword = ksKeyPassword
                enableV1Signing = true
                enableV2Signing = true
            }
        }
        val debugKsPath = System.getenv("NEXORA_DEBUG_KEYSTORE_PATH")
        val debugKsPassword = System.getenv("NEXORA_DEBUG_KEYSTORE_PASSWORD")
        val debugKsAlias = System.getenv("NEXORA_DEBUG_KEY_ALIAS")
        val debugKsKeyPassword = System.getenv("NEXORA_DEBUG_KEY_PASSWORD")
        val debugKsFile = debugKsPath?.takeIf { it.isNotBlank() }?.let(::file)
        if (
            debugKsFile != null &&
            debugKsFile.isFile &&
            !debugKsPassword.isNullOrBlank() &&
            !debugKsAlias.isNullOrBlank() &&
            !debugKsKeyPassword.isNullOrBlank()
        ) {
            getByName("debug") {
                storeFile = debugKsFile
                storePassword = debugKsPassword
                keyAlias = debugKsAlias
                keyPassword = debugKsKeyPassword
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            isDebuggable = true
            signingConfig = signingConfigs.getByName("debug")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.findByName("release")
            val isReleaseTaskRequested = gradle.startParameter.taskNames.any {
                it.contains("Release", ignoreCase = true)
            }
            if (signingConfig == null && isReleaseTaskRequested) {
                logger.warn(
                    "NEXORA WARNING: Release APK dibangun TANPA signingConfig (unsigned). " +
                        "APK unsigned TIDAK dapat dipasang di Android (INSTALL_PARSE_FAILED_NO_CERTIFICATES). " +
                        "Atur lengkap env NEXORA_KEYSTORE_PATH (file valid), NEXORA_KEYSTORE_PASSWORD, " +
                        "NEXORA_KEY_ALIAS, dan NEXORA_KEY_PASSWORD melalui GitHub Secrets, atau gunakan APK debug."
                )
            }
            ndk {
                debugSymbolLevel = "SYMBOL_TABLE"
            }
        }
    }

    bundle {
        abi {
            enableSplit = true
        }
        density {
            enableSplit = true
        }
        language {
            enableSplit = true
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        jniLibs {
            // Keep .so libraries uncompressed & page-aligned (16KB arm64-v8a / 4KB armeabi-v7a) for Android 10-15+.
            useLegacyPackaging = false
        }
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
            excludes += "/META-INF/DEPENDENCIES"
            excludes += "/META-INF/LICENSE*"
            excludes += "/META-INF/NOTICE*"
            excludes += "/META-INF/*.version"
            excludes += "DebugProbesKt.bin"
            excludes += "**/*.kotlin_builtins"
        }
    }

    androidResources {
        // Keep PPSSPP v1.18.1 .zim atlases uncompressed for fast extraction & integrity verification.
        noCompress += listOf("zim")
    }

    lint {
        disable += "InvalidPackage"
    }
}

dependencies {
    implementation(project(":core:ui"))
    implementation(project(":core:windowmanager"))
    implementation(project(":core:data"))
    implementation(project(":core:system"))
    implementation(project(":core:native"))
    implementation(project(":runtime:api"))
    implementation(project(":runtime:wine-adapter"))
    implementation(project(":runtime:box64-validator"))
    implementation(project(":runtime:builtin"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons)
    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    implementation(libs.androidx.webkit)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)

    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)

    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
`,
  },
  {
    path: 'app/proguard-rules.pro',
    module: ':app',
    language: 'properties',
    description: 'Aturan R8/ProGuard agar JNI bridge dan kontrak Room tetap aman saat minify.',
    content: `# Keep debug info attributes so Release crash stack traces remain diagnosable
-keepattributes SourceFile,LineNumberTable,Signature,InnerClasses,EnclosingMethod,RuntimeVisibleAnnotations,RuntimeInvisibleAnnotations,AnnotationDefault,*Annotation*
-keepattributes JavascriptInterface
-renamesourcefileattribute SourceFile

# Keep AndroidX @Keep annotated members
-keep @androidx.annotation.Keep class * { *; }
-keepclassmembers class * {
    @androidx.annotation.Keep <fields>;
    @androidx.annotation.Keep <methods>;
}

# Keep AndroidManifest components explicitly under R8 fullMode
-keep class com.nexora.desktop.NexoraApplication { *; }
-keep class com.nexora.desktop.MainActivity { *; }
-keep class com.nexora.desktop.overlay.FloatingDesktopOverlayService { *; }
-keep class com.nexora.desktop.gaming.GamepadOverlayService { *; }
-keep class com.nexora.desktop.gaming.XGameAssistantOverlayService { *; }
-keep class com.nexora.desktop.keymapper.** { *; }
-keep class com.nexora.system.keymapper.** { *; }
-keep class com.nexora.data.keymapper.** { *; }
-keep class com.nexora.system.pshub.** { *; }
-keep class com.nexora.desktop.psp.** { *; }
-keep class org.ppsspp.ppsspp.** { *; }
-keep class com.nexora.system.apk.PackageInstallResultReceiver { *; }
-keep class com.nexora.desktop.di.** { *; }

# Keep JNI bridge methods for arm64-v8a and armeabi-v7a native libraries
-keep class com.nexora.nativecore.NexoraNativeBridge { *; }
-keep class com.nexora.runtime.wine.NativeRuntimeProbe { *; }
-keep class com.nexora.runtime.builtin.NativeEngineProbe { *; }
-keepclasseswithmembernames class * {
    native <methods>;
}

# Keep Room database, entities, DAOs, migrations & runtime manifest DTOs (R8 fullMode safe)
-keep class com.nexora.data.*Entity { *; }
-keep class com.nexora.data.NexoraDatabase { *; }
-keep class com.nexora.data.NexoraDatabase_Impl { *; }
-keep class com.nexora.data.** { *; }
-keep class * extends androidx.room.RoomDatabase { *; }
-keep class androidx.room.** { *; }
-keep class androidx.sqlite.** { *; }
-keep class androidx.datastore.** { *; }
-keep class com.nexora.runtime.api.** { *; }
-keep class com.nexora.runtime.builtin.** { *; }
-keep class com.nexora.runtime.wine.** { *; }
-keep class com.nexora.runtime.box64.** { *; }

# Keep WebView JavaScript bridge methods & system services intact under R8 minify in Release APKs
-keep class com.nexora.desktop.bridge.NexoraWebViewBridge { *; }
-keepclassmembers class com.nexora.desktop.bridge.NexoraWebViewBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.nexora.desktop.browser.** { *; }
-keep class com.nexora.desktop.ota.** { *; }
-keep class com.nexora.system.apps.AndroidWindowCompatibility { *; }
-keep class com.nexora.system.apps.UniversalAppCatalog { *; }
-keep class com.nexora.system.apps.UniversalFloatingWindowEngine { *; }
-keep class com.nexora.system.apps.** { *; }
-keep class com.nexora.system.apk.** { *; }
-keep class com.nexora.system.files.** { *; }
-keep class com.nexora.system.gaming.** { *; }
-keep class com.nexora.system.gpu.** { *; }
-keep class com.nexora.system.info.** { *; }
-keep class com.nexora.system.launcher.** { *; }
-keep class com.nexora.system.logging.** { *; }
-keep class com.nexora.system.perf.** { *; }
-keep class com.nexora.system.security.** { *; }
-keep class androidx.webkit.** { *; }

# Keep JSON & archive extraction libraries used by runtime installer/manifest loader
-keep class org.json.** { *; }
-keep class org.apache.commons.compress.** { *; }
-keep class org.tukaani.xz.** { *; }
-dontwarn org.apache.commons.compress.**
-dontwarn org.tukaani.xz.**
-dontwarn java.lang.instrument.**
-dontwarn javax.annotation.**
`,
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    module: ':app',
    language: 'xml',
    description: 'Manifest dengan permission minimal tanpa root dan dukungan PackageInstaller.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Dukungan penuh seluruh ukuran layar & density tanpa letterboxing -->
    <supports-screens
        android:anyDensity="true"
        android:largeScreens="true"
        android:normalScreens="true"
        android:resizeable="true"
        android:smallScreens="true"
        android:xlargeScreens="true" />

    <!-- Minimal permissions: INTERNET (HTTPS only), ACCESS_NETWORK_STATE (offline OTA detection), REQUEST_INSTALL_PACKAGES via PackageInstaller, and optional SYSTEM_ALERT_WINDOW ONLY for explicit floating mini-dock overlay (never requested silently) -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
    <!-- Granular read-only media access for MediaStore API (Android 13+ / API 33+); strictly Scoped Storage compliant -->
    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
    <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />
    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
    <uses-permission
        android:name="android.permission.READ_EXTERNAL_STORAGE"
        android:maxSdkVersion="32" />
    <!-- Downloads, EXE, ZIP, APK, ISO, and ROM access uses Android Storage Access Framework (SAF) + app-private storage only. -->

    <!-- Package visibility Android 11+ (API 30+) resmi untuk mendeteksi semua aplikasi launcher tanpa QUERY_ALL_PACKAGES -->
    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
        <package android:name="com.android.chrome" />
        <package android:name="com.google.android.youtube" />
        <package android:name="com.google.android.gm" />
        <package android:name="com.android.vending" />
        <package android:name="com.microsoft.office.outlook" />
        <package android:name="com.spotify.music" />
        <package android:name="com.discord" />
        <package android:name="org.mozilla.firefox" />
        <package android:name="com.microsoft.emmx" />
    </queries>

    <uses-feature
        android:name="android.hardware.vulkan.level"
        android:required="false"
        android:version="0" />
    <uses-feature
        android:glEsVersion="0x00030000"
        android:required="true" />

    <application
        android:name=".NexoraApplication"
        android:allowBackup="false"
        android:dataExtractionRules="@xml/data_extraction_rules"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:networkSecurityConfig="@xml/network_security_config"
        android:resizeableActivity="true"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.NEXORA"
        android:usesCleartextTraffic="false">

        <!-- Mencegah letterboxing rasio lama (16:9 / 18.5:9) pada ROM Android 10+ OEM (MIUI/OneUI/dll) -->
        <meta-data
            android:name="android.max_aspect"
            android:value="3.0" />

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|density|fontScale|keyboard|keyboardHidden|uiMode"
            android:exported="true"
            android:launchMode="singleTask"
            android:resizeableActivity="true"
            android:screenOrientation="landscape"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <receiver
            android:name="com.nexora.system.apk.PackageInstallResultReceiver"
            android:exported="false" />

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/nexora_file_paths" />
        </provider>

        <!-- Optional TYPE_APPLICATION_OVERLAY mini-dock service (only started after explicit user consent & Settings.canDrawOverlays) -->
        <service
            android:name=".overlay.FloatingDesktopOverlayService"
            android:exported="false"
            android:stopWithTask="false" />

        <!-- Optional non-touchable TYPE_APPLICATION_OVERLAY gamepad mapping guide (only started with explicit user consent) -->
        <service
            android:name=".gaming.GamepadOverlayService"
            android:exported="false"
            android:stopWithTask="false" />

        <!-- Optional floating TYPE_APPLICATION_OVERLAY panel for NEXORA X-GAME Assistant (explicit user consent only) -->
        <service
            android:name=".gaming.XGameAssistantOverlayService"
            android:exported="false"
            android:stopWithTask="false" />

        <!-- NEXORA KEYMAPPER optional launcher activity, overlay service, and opt-in AccessibilityService -->
        <activity
            android:name=".keymapper.KeymapperActivity"
            android:exported="false"
            android:theme="@style/Theme.NexoraDesktop" />

        <service
            android:name=".keymapper.OverlayManager"
            android:exported="false"
            android:stopWithTask="false" />

        <service
            android:name=".keymapper.TouchMappingService"
            android:exported="false"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/keymapper_accessibility_service" />
        </service>

        <!-- NEXORA Integrated PSP Emulator Activity (in-process host for official PPSSPP GPL-2.0-or-later core) -->
        <activity
            android:name=".psp.PspEmulatorActivity"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|density|fontScale|keyboard|keyboardHidden|uiMode|navigation"
            android:exported="false"
            android:hardwareAccelerated="true"
            android:launchMode="singleTop"
            android:resizeableActivity="false"
            android:screenOrientation="landscape"
            android:theme="@style/Theme.NexoraDesktop" />
    </application>
</manifest>
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/overlay/FloatingDesktopOverlayService.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Service WindowManager TYPE_APPLICATION_OVERLAY opsional untuk mini-dock desktop mengambang dengan drag, buka ulang desktop, dan tutup. Hanya aktif setelah izin eksplisit pengguna.',
    content: `package com.nexora.desktop.overlay

import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.nexora.desktop.MainActivity
import com.nexora.system.logging.NexoraLogger

/**
 * Optional floating mini-dock overlay using Android WindowManager TYPE_APPLICATION_OVERLAY.
 *
 * Strictly enforces:
 * - Never starts unless Settings.canDrawOverlays(this) is explicitly granted by the user.
 * - Uses FLAG_NOT_FOCUSABLE so underlying apps keep keyboard/input focus.
 * - Supports drag repositioning, reopen NEXORA Desktop, and clean self-dismissal.
 */
class FloatingDesktopOverlayService : Service() {

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var layoutParams: WindowManager.LayoutParams? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }

        if (!Settings.canDrawOverlays(this)) {
            NexoraLogger.warn("Overlay", "Izin SYSTEM_ALERT_WINDOW belum diberikan; layanan overlay dihentikan.")
            isRunning = false
            stopSelf()
            return START_NOT_STICKY
        }

        if (overlayView == null) {
            attachOverlay()
        }
        return START_STICKY
    }

    private fun attachOverlay() {
        val wm = getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: run {
            stopSelf()
            return
        }
        windowManager = wm

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(16)
            y = dp(120)
        }
        layoutParams = params

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(7), dp(8), dp(7))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(20).toFloat()
                setColor(Color.parseColor("#E6081333"))
                setStroke(dp(1), Color.parseColor("#8038BDF8"))
            }
            elevation = dp(10).toFloat()
        }

        val titleBtn = TextView(this).apply {
            text = "NEXORA"
            setTextColor(Color.parseColor("#F8FAFC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(4), dp(2), dp(8), dp(2))
            setOnClickListener {
                val reopen = Intent(this@FloatingDesktopOverlayService, MainActivity::class.java).apply {
                    addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                            Intent.FLAG_ACTIVITY_SINGLE_TOP or
                            Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
                    )
                }
                runCatching { startActivity(reopen) }
            }
        }

        val closeBtn = TextView(this).apply {
            text = "✕"
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(6), dp(2), dp(4), dp(2))
            setOnClickListener { stopSelf() }
        }

        container.addView(titleBtn)
        container.addView(closeBtn)

        var startX = 0
        var startY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false

        container.setOnTouchListener { _, event ->
            val lp = layoutParams ?: return@setOnTouchListener false
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = lp.x
                    startY = lp.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - touchX).toInt()
                    val dy = (event.rawY - touchY).toInt()
                    if (kotlin.math.abs(dx) > 6 || kotlin.math.abs(dy) > 6) {
                        moved = true
                    }
                    if (moved) {
                        val metrics = resources.displayMetrics
                        lp.x = (startX + dx).coerceIn(0, (metrics.widthPixels - container.width).coerceAtLeast(0))
                        lp.y = (startY + dy).coerceIn(0, (metrics.heightPixels - container.height).coerceAtLeast(0))
                        runCatching { wm.updateViewLayout(container, lp) }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        titleBtn.performClick()
                    }
                    true
                }
                else -> false
            }
        }

        val added = runCatching {
            wm.addView(container, params)
            overlayView = container
            isRunning = true
            NexoraLogger.info("Overlay", "Mini-dock overlay aktif.")
            true
        }.getOrElse { err ->
            NexoraLogger.error("Overlay", "Gagal memasang TYPE_APPLICATION_OVERLAY", err)
            isRunning = false
            stopSelf()
            false
        }
        if (!added) return
    }

    override fun onDestroy() {
        overlayView?.let { view ->
            runCatching { windowManager?.removeView(view) }
        }
        overlayView = null
        windowManager = null
        layoutParams = null
        isRunning = false
        super.onDestroy()
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    companion object {
        const val ACTION_START = "com.nexora.desktop.overlay.ACTION_START"
        const val ACTION_STOP = "com.nexora.desktop.overlay.ACTION_STOP"

        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context): Boolean {
            if (!Settings.canDrawOverlays(context)) return false
            val intent = Intent(context, FloatingDesktopOverlayService::class.java).apply {
                action = ACTION_START
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }

        fun stop(context: Context): Boolean {
            val intent = Intent(context, FloatingDesktopOverlayService::class.java).apply {
                action = ACTION_STOP
            }
            return runCatching {
                context.stopService(intent)
                isRunning = false
                true
            }.getOrDefault(false)
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/NexoraApplication.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Inisialisasi dependensi singleton aman tanpa root dan crash logging.',
    content: `package com.nexora.desktop

import android.app.Application
import android.content.ComponentCallbacks2
import android.os.Build
import android.os.Process
import android.os.SystemClock
import android.util.Log
import com.nexora.desktop.di.DefaultNexoraContainer
import com.nexora.desktop.di.NexoraContainer
import com.nexora.system.logging.NexoraLogger
import com.nexora.system.perf.NexoraMemoryGuard
import com.nexora.system.perf.NexoraStartupTracker
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class NexoraApplication : Application() {
    lateinit var container: NexoraContainer
        private set

    @Volatile
    var startupError: String? = null
        private set

    fun hasContainer(): Boolean = ::container.isInitialized

    fun crashLogFile(): File = File(filesDir, CRASH_LOG_FILE_NAME)

    fun readLastCrashReport(): String? = runCatching {
        val f = crashLogFile()
        if (f.exists() && f.isFile && f.length() > 0L) {
            f.readText(Charsets.UTF_8).take(MAX_CRASH_LOG_CHARS)
        } else {
            null
        }
    }.getOrNull()

    fun clearLastCrashReport() {
        runCatching {
            val f = crashLogFile()
            if (f.exists()) f.delete()
        }
    }

    private fun persistCrashReport(threadName: String, throwable: Throwable) {
        runCatching {
            val ts = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US).format(Date())
            val abis = Build.SUPPORTED_ABIS?.joinToString(",").orEmpty()
            val is64 = runCatching { Process.is64Bit() }.getOrDefault(false)
            val trace = Log.getStackTraceString(throwable)
            val report = buildString {
                appendLine("NEXORA Fatal Crash Report")
                appendLine("Timestamp  : $ts")
                appendLine("Version    : \${BuildConfig.VERSION_NAME} (\${BuildConfig.VERSION_CODE}) [\${BuildConfig.BUILD_TYPE}]")
                appendLine("SDK / OS   : API \${Build.VERSION.SDK_INT} (\${Build.VERSION.RELEASE})")
                appendLine("Device     : \${Build.MANUFACTURER} \${Build.MODEL}")
                appendLine("ABIs       : $abis")
                appendLine("Process64  : $is64")
                appendLine("Thread     : $threadName")
                appendLine("Exception  : \${throwable::class.java.name}: \${throwable.message}")
                appendLine("--- Stack Trace ---")
                appendLine(trace)
            }.take(MAX_CRASH_LOG_CHARS)
            crashLogFile().writeText(report, Charsets.UTF_8)
        }
    }

    override fun onCreate() {
        super.onCreate()
        NexoraStartupTracker.markAppCreate(SystemClock.elapsedRealtime())

        // Install crash handler BEFORE initializing DI/container/native components
        // so early fatal startup exceptions are always persisted to disk for diagnostics.
        val previousHandler = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            NexoraLogger.error("Crash", "Unhandled exception di \${thread.name}", throwable)
            persistCrashReport(thread.name, throwable)
            previousHandler?.uncaughtException(thread, throwable)
        }

        val abis = Build.SUPPORTED_ABIS?.joinToString(",").orEmpty()
        val is64 = runCatching { Process.is64Bit() }.getOrDefault(false)
        NexoraLogger.info(
            "Startup",
            "[STARTUP] app_onCreate_start version=\${BuildConfig.VERSION_NAME} buildType=\${BuildConfig.BUILD_TYPE} api=\${Build.VERSION.SDK_INT} abis=[$abis] process64=$is64"
        )

        try {
            container = DefaultNexoraContainer(this)
            NexoraLogger.info("Startup", "[STARTUP] container_init_ok")
        } catch (t: Throwable) {
            val detail = "\${t::class.java.simpleName}: \${t.message ?: "unknown error"}"
            startupError = detail
            NexoraLogger.error("Startup", "[STARTUP] container_init_failed: $detail", t)
            persistCrashReport("main (Application.onCreate)", t)
        }
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        val decision = NexoraMemoryGuard.recordTrim(level)
        if (decision.clearCaches) {
            NexoraLogger.trimBuffer()
            NexoraLogger.warn("Memory", decision.summary)
        }
    }

    override fun onLowMemory() {
        super.onLowMemory()
        val decision = NexoraMemoryGuard.recordTrim(ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL)
        NexoraLogger.trimBuffer()
        NexoraLogger.error("Memory", "onLowMemory dipanggil: \${decision.summary}")
    }

    companion object {
        private const val CRASH_LOG_FILE_NAME = "nexora_last_crash.txt"
        private const val MAX_CRASH_LOG_CHARS = 32_768
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/MainActivity.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Entry point Activity edge-to-edge yang memuat UI utama NEXORA Windows 11 Desktop (bundle Vite dist/ via WebViewAssetLoader) dan bridge native Android.',
    content: `package com.nexora.desktop

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.StatFs
import android.os.SystemClock
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.Typeface
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import com.nexora.desktop.bridge.NexoraWebViewBridge
import com.nexora.desktop.browser.NexoraBrowserEngine
import com.nexora.desktop.gaming.GamepadOverlayService
import com.nexora.desktop.gaming.XGameAssistantOverlayService
import com.nexora.desktop.keymapper.OverlayManager as KeymapperOverlayService
import com.nexora.desktop.keymapper.TouchMappingService
import com.nexora.desktop.ota.NexoraOtaUpdateManager
import com.nexora.desktop.overlay.FloatingDesktopOverlayService
import com.nexora.runtime.builtin.AutoApkDetector
import com.nexora.runtime.builtin.BootstrapOperationMode
import com.nexora.runtime.builtin.DeviceRuntimeProfile
import com.nexora.runtime.builtin.ExeLaunchResult
import com.nexora.runtime.builtin.NativeEngineProbe
import com.nexora.runtime.builtin.WindowsInstallOutcome
import com.nexora.system.apps.AndroidAppLauncher
import com.nexora.system.apps.AndroidWindowCompatibility
import com.nexora.system.apps.UniversalAppCatalog
import com.nexora.system.apps.UniversalFloatingWindowEngine
import com.nexora.system.gaming.GamepadDeviceManager
import com.nexora.system.gaming.GamepadProfileStore
import com.nexora.system.gaming.NexoraXGameManager
import com.nexora.system.keymapper.GameProfileManager
import com.nexora.system.keymapper.InputDeviceManager
import com.nexora.system.keymapper.KeyboardEventManager
import com.nexora.system.keymapper.MouseEventManager
import com.nexora.system.pshub.PpssppIntegrationManager
import com.nexora.system.pshub.PspEmulatorConfig
import com.nexora.system.pshub.PspSafGameScanner
import com.nexora.system.pshub.PspSaveManager
import com.nexora.system.pshub.PsHubLibraryStore
import com.nexora.system.launcher.ApplicationLaunchManager
import com.nexora.system.logging.NexoraLogger
import com.nexora.system.perf.NexoraStartupTracker
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Locale
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {

    private var webView: WebView? = null
    private var browserContainer: FrameLayout? = null
    private var fullscreenVideoContainer: FrameLayout? = null
    private var browserEngine: NexoraBrowserEngine? = null
    private var appCatalog: UniversalAppCatalog? = null
    private var floatingWindowEngine: UniversalFloatingWindowEngine? = null
    private var gamepadManager: GamepadDeviceManager? = null
    private var gamepadProfileStore: GamepadProfileStore? = null
    private var xgameManager: NexoraXGameManager? = null
    private var keymapperInputDevices: InputDeviceManager? = null
    private var keymapperKeyboard: KeyboardEventManager? = null
    private var keymapperMouse: MouseEventManager? = null
    private var keymapperProfileManager: GameProfileManager? = null
    private var ppssppManager: PpssppIntegrationManager? = null
    private var pspScanner: PspSafGameScanner? = null
    private var pspSaveManager: PspSaveManager? = null
    private var psHubStore: PsHubLibraryStore? = null
    private var otaUpdateManager: NexoraOtaUpdateManager? = null
    private var originalWindowCallback: Window.Callback? = null
    private var errorOverlay: LinearLayout? = null
    private var errorMessageView: TextView? = null
    private var errorLogView: TextView? = null
    private var rootContainer: FrameLayout? = null
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var hasReportedFirstFrame = false
    private val runtimeExecutor = Executors.newSingleThreadExecutor()

    private fun safeContainer(): com.nexora.desktop.di.NexoraContainer? {
        val app = application as? NexoraApplication ?: return null
        return if (app.hasContainer()) app.container else null
    }

    private var lastInsetTopPx = 0
    private var lastInsetRightPx = 0
    private var lastInsetBottomPx = 0
    private var lastInsetLeftPx = 0

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        val flags = result.data?.flags ?: 0
        if (!uris.isNullOrEmpty()) {
            val saf = getSafFileManager()
            uris.forEach { uri ->
                if (uri.scheme.equals("content", ignoreCase = true)) {
                    runCatching { saf.takePersistableReadPermission(uri, flags) }
                }
            }
        }
        fileChooserCallback?.onReceiveValue(uris)
        fileChooserCallback = null
    }

    private fun getSafFileManager(): com.nexora.system.files.SafFileManager =
        safeContainer()?.safFileManager ?: com.nexora.system.files.SafFileManager(this)

    private val mediaStoreManager by lazy {
        com.nexora.system.files.MediaStoreManager(applicationContext)
    }

    private val appPrivateStorageManager by lazy {
        com.nexora.system.files.AppPrivateStorageManager(applicationContext)
    }

    private val storageLocationsRepo by lazy {
        com.nexora.system.files.StorageLocationsRepository(
            context = applicationContext,
            safFileManager = getSafFileManager(),
            mediaStoreManager = mediaStoreManager,
            appPrivateStorageManager = appPrivateStorageManager,
        )
    }

    private val mediaPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val statusObj = JSONObject(mediaStoreManager.getPermissionStatusJson())
            .put("requestedResults", JSONObject(results.mapValues { it.value }))
        dispatchSafEvent("nexora:storage-permission-event", statusObj.toString())
    }

    private val activeStagingCancels = java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.atomic.AtomicBoolean>()

    private fun getWindowsStagingDir(): File =
        File(filesDir, "windows_staged").apply { if (!exists()) mkdirs() }

    private val safDocumentLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val data = result.data
        val uri = data?.data
        if (result.resultCode != RESULT_OK || uri == null) {
            dispatchSafEvent(
                "nexora:saf-file-event",
                JSONObject()
                    .put("status", "cancelled")
                    .put("message", "Pemilihan file dibatalkan.")
                    .toString()
            )
            return@registerForActivityResult
        }
        val saf = getSafFileManager()
        val persisted = try {
            saf.takePersistableReadPermission(uri, data.flags)
        } catch (sec: SecurityException) {
            NexoraLogger.warn("SAF", "SecurityException persist read permission: \${sec.message}")
            false
        }
        val readable = try {
            saf.isUriStillReadable(uri)
        } catch (io: java.io.IOException) {
            NexoraLogger.warn("SAF", "IOException cek keterbacaan URI: \${io.message}")
            false
        } catch (sec: SecurityException) {
            NexoraLogger.warn("SAF", "SecurityException cek keterbacaan URI: \${sec.message}")
            false
        }
        val isDownloads = saf.isDownloadsTreeUri(uri)
        dispatchSafEvent(
            "nexora:saf-file-event",
            JSONObject()
                .put("status", "selected")
                .put("uri", uri.toString())
                .put("persisted", persisted)
                .put("readable", readable)
                .put("isDownloads", isDownloads)
                .put("message", if (readable) "File berhasil dipilih." else "File dipilih, namun izin baca belum terverifikasi.")
                .toString()
        )
        if (!runtimeExecutor.isShutdown) {
            runtimeExecutor.execute {
                val stagedJson = stageWindowsPackageInternal(uri.toString(), emitEvents = true)
                dispatchSafEvent("nexora:saf-file-event", stagedJson)
            }
        }
    }

    private val safCreateDocumentLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uri = result.data?.data
        if (result.resultCode != RESULT_OK || uri == null) {
            dispatchSafEvent(
                "nexora:saf-file-event",
                JSONObject()
                    .put("status", "cancelled")
                    .put("message", "Pembuatan dokumen dibatalkan.")
                    .toString()
            )
            return@registerForActivityResult
        }
        val persisted = getSafFileManager().takePersistablePermission(uri, result.data?.flags ?: 0)
        dispatchSafEvent(
            "nexora:saf-file-event",
            JSONObject()
                .put("status", "created")
                .put("uri", uri.toString())
                .put("persisted", persisted)
                .put("message", "Dokumen baru berhasil dibuat melalui Android SAF.")
                .toString()
        )
    }

    private val safTreeLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val data = result.data
        val treeUri = data?.data
        if (result.resultCode != RESULT_OK || treeUri == null) {
            dispatchSafEvent(
                "nexora:saf-folder-event",
                JSONObject()
                    .put("status", "cancelled")
                    .put("message", "Pemilihan folder dibatalkan.")
                    .toString()
            )
            return@registerForActivityResult
        }
        val saf = getSafFileManager()
        val persisted = saf.takePersistablePermission(treeUri, data.flags)
        if (!runtimeExecutor.isShutdown) {
            runtimeExecutor.execute {
                val listingJson = listSafFolderEntriesJson(treeUri.toString(), persisted)
                dispatchSafEvent("nexora:saf-folder-event", listingJson)
            }
        }
    }

    private val pspTreeLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val data = result.data
        val treeUri = data?.data
        if (result.resultCode != RESULT_OK || treeUri == null) {
            dispatchSafEvent(
                "nexora:pshub-scan-event",
                JSONObject()
                    .put("ok", false)
                    .put("status", "cancelled")
                    .put("message", "Pemilihan folder game PSP dibatalkan.")
                    .toString()
            )
            return@registerForActivityResult
        }
        val scanner = pspScanner ?: PspSafGameScanner(this).also { pspScanner = it }
        val persisted = scanner.takePersistablePermission(treeUri, data.flags)
        psHubStore?.saveLastTreeUri(treeUri.toString())
        if (!runtimeExecutor.isShutdown) {
            runtimeExecutor.execute {
                val scanJson = scanner.scanFolderTreeJson(treeUri, persisted)
                dispatchSafEvent("nexora:pshub-scan-event", scanJson)
            }
        }
    }

    private val pspBackupCreateLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/zip")
    ) { destUri ->
        if (destUri == null) {
            dispatchSafEvent(
                "nexora:pshub-save-event",
                JSONObject().put("ok", false).put("action", "backup").put("message", "Backup dibatalkan.").toString()
            )
            return@registerForActivityResult
        }
        val mgr = pspSaveManager ?: PspSaveManager(this).also { pspSaveManager = it }
        if (!runtimeExecutor.isShutdown) {
            runtimeExecutor.execute {
                val res = JSONObject(mgr.backupToSafUri(destUri)).put("action", "backup").toString()
                dispatchSafEvent("nexora:pshub-save-event", res)
            }
        }
    }

    private val pspRestoreOpenLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { srcUri ->
        if (srcUri == null) {
            dispatchSafEvent(
                "nexora:pshub-save-event",
                JSONObject().put("ok", false).put("action", "restore").put("message", "Restore dibatalkan.").toString()
            )
            return@registerForActivityResult
        }
        val mgr = pspSaveManager ?: PspSaveManager(this).also { pspSaveManager = it }
        if (!runtimeExecutor.isShutdown) {
            runtimeExecutor.execute {
                val res = JSONObject(mgr.restoreFromSafUri(srcUri)).put("action", "restore").toString()
                dispatchSafEvent("nexora:pshub-save-event", res)
            }
        }
    }

    private val assetLoader: WebViewAssetLoader by lazy {
        WebViewAssetLoader.Builder()
            .setDomain(ASSET_HOST)
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        NexoraLogger.info("Startup", "[STARTUP] activity_onCreate_start sdk=\${Build.VERSION.SDK_INT} abi=\${Build.SUPPORTED_ABIS?.firstOrNull().orEmpty()}")

        runCatching {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
        }.onFailure { err ->
            NexoraLogger.warn("Startup", "Gagal mengunci orientasi landscape: \${err.message}")
        }

        NexoraStartupTracker.markActivityCreate(SystemClock.elapsedRealtime())
        runCatching {
            enableEdgeToEdge(
                statusBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
                navigationBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT)
            )
        }.onFailure { err ->
            NexoraLogger.warn("Startup", "enableEdgeToEdge dilewati: \${err.message}")
        }
        runCatching {
            WindowCompat.setDecorFitsSystemWindows(window, false)
        }.onFailure { err ->
            NexoraLogger.warn("Startup", "setDecorFitsSystemWindows dilewati: \${err.message}")
        }
        configureDisplayCutoutAndBars()

        val root = FrameLayout(this).apply {
            setBackgroundColor(BACKGROUND_COLOR)
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        rootContainer = root

        val browserLayer = FrameLayout(this).apply {
            setBackgroundColor(AndroidColor.parseColor("#0F172A"))
            visibility = View.GONE
        }
        browserContainer = browserLayer
        val fullscreenLayer = FrameLayout(this).apply {
            setBackgroundColor(AndroidColor.BLACK)
            visibility = View.GONE
        }
        fullscreenVideoContainer = fullscreenLayer

        runCatching {
            browserEngine = NexoraBrowserEngine(
                activity = this,
                browserContainer = browserLayer,
                fullscreenContainer = fullscreenLayer,
                onEventJson = { eventJson -> dispatchBrowserEvent(eventJson) },
                onRequestFileChooser = { cb, params -> launchSafFileChooser(cb, params) },
            )
        }.onFailure { err ->
            NexoraLogger.error("Startup", "Inisialisasi NexoraBrowserEngine gagal (non-fatal)", err)
        }

        runCatching {
            gamepadProfileStore = GamepadProfileStore(this)
            gamepadManager = GamepadDeviceManager(
                context = this,
                onEventJson = { eventJson -> dispatchGamepadEvent(eventJson) },
            ).also { it.startListening() }
        }.onFailure { err ->
            NexoraLogger.error("Startup", "Inisialisasi GamepadManager gagal (non-fatal)", err)
        }

        runCatching {
            xgameManager = NexoraXGameManager(this)
        }.onFailure { err ->
            NexoraLogger.error("Startup", "Inisialisasi NexoraXGameManager gagal (non-fatal)", err)
        }

        runCatching {
            keymapperProfileManager = GameProfileManager(this)
            keymapperInputDevices = InputDeviceManager(this) { json ->
                dispatchKeymapperEvent("nexora:keymapper-devices", json)
            }.also { it.startListening() }
            keymapperKeyboard = KeyboardEventManager { json ->
                dispatchKeymapperEvent("nexora:keymapper-input", json)
            }
            keymapperMouse = MouseEventManager { json ->
                dispatchKeymapperEvent("nexora:keymapper-input", json)
            }
        }.onFailure { err ->
            NexoraLogger.error("Startup", "Inisialisasi Keymapper gagal (non-fatal)", err)
        }

        runCatching {
            ppssppManager = PpssppIntegrationManager(this)
            pspScanner = PspSafGameScanner(this)
            pspSaveManager = PspSaveManager(this)
            psHubStore = PsHubLibraryStore(this)
        }.onFailure { err ->
            NexoraLogger.error("Startup", "Inisialisasi PlayStation Hub gagal (non-fatal)", err)
        }

        runCatching {
            otaUpdateManager = NexoraOtaUpdateManager(
                context = this,
                onEventJson = { eventJson -> dispatchOtaEvent(eventJson) },
            ).also { it.cleanupStalePartFiles() }
        }.onFailure { err ->
            NexoraLogger.error("Startup", "Inisialisasi NexoraOtaUpdateManager gagal (non-fatal)", err)
        }

        val overlay = buildErrorOverlay()
        errorOverlay = overlay

        val webViewResult = runCatching {
            createDesktopWebView()
        }
        val desktopWebView = webViewResult.getOrNull()
        webView = desktopWebView
        if (desktopWebView != null) {
            root.addView(
                desktopWebView,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
            NexoraLogger.info("Startup", "[STARTUP] webview_created_ok")
        } else {
            val webErr = webViewResult.exceptionOrNull()
            NexoraLogger.error("Startup", "[STARTUP] webview_create_failed", webErr)
        }

        root.addView(
            browserLayer,
            FrameLayout.LayoutParams(0, 0)
        )
        root.addView(
            fullscreenLayer,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        root.addView(
            overlay,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val sysBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val mode = loadSavedSystemBarsMode()
            val hideNav = mode != MODE_SHOW_BARS
            val hideStatus = mode != MODE_SHOW_BARS
            // Avoid leftover empty padding when Navigation Bar / Status Bar is hidden,
            // while still respecting physical display cutouts on device edges.
            lastInsetTopPx = if (hideStatus) cutout.top else maxOf(sysBars.top, cutout.top)
            lastInsetRightPx = if (hideNav) cutout.right else maxOf(sysBars.right, cutout.right)
            lastInsetBottomPx = if (hideNav) cutout.bottom else maxOf(sysBars.bottom, cutout.bottom)
            lastInsetLeftPx = if (hideNav) cutout.left else maxOf(sysBars.left, cutout.left)
            injectSafeAreaInsets()
            insets
        }

        setContentView(root)
        installKeyEventCallback()

        val appStartupError = (application as? NexoraApplication)?.startupError
        if (desktopWebView == null) {
            val cause = webViewResult.exceptionOrNull()
            val detail = "\${cause?.javaClass?.simpleName ?: "WebViewError"}: \${cause?.message ?: "Android System WebView tidak tersedia atau sedang diperbarui."}"
            showErrorOverlay(
                "Android System WebView gagal diinisialisasi ($detail). Perbarui/aktifkan Android System WebView di Play Store lalu coba lagi.",
                includeCrashReport = true,
            )
        } else {
            if (!appStartupError.isNullOrBlank()) {
                NexoraLogger.warn("Startup", "Container startup error terdeteksi: $appStartupError")
            }
            runCatching { clearCacheOnAppUpdate(desktopWebView) }
                .onFailure { NexoraLogger.warn("Startup", "clearCacheOnAppUpdate dilewati: \${it.message}") }
            runCatching { scheduleRuntimeOperation("restore") }
                .onFailure { NexoraLogger.warn("Startup", "scheduleRuntimeOperation(restore) gagal: \${it.message}") }
            loadDesktopUi()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (browserEngine?.isFullscreenVideoActive() == true) {
                    browserEngine?.exitFullscreenVideo()
                    return
                }
                val activeWeb = webView
                if (activeWeb != null) {
                    activeWeb.evaluateJavascript(
                        "(function(){var ev=new CustomEvent('nexora:back-pressed',{cancelable:true});return !window.dispatchEvent(ev);})();"
                    ) { handled ->
                        if (handled != "true") {
                            if (activeWeb.canGoBack()) {
                                activeWeb.goBack()
                            } else {
                                moveTaskToBack(true)
                            }
                        }
                    }
                } else {
                    moveTaskToBack(true)
                }
            }
        })
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createDesktopWebView(): WebView {
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        return WebView(this).apply {
            setBackgroundColor(BACKGROUND_COLOR)
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
            isNestedScrollingEnabled = true
            isHorizontalScrollBarEnabled = false
            isVerticalScrollBarEnabled = false

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = false
                allowFileAccess = false
                allowContentAccess = false
                javaScriptCanOpenWindowsAutomatically = false
                mediaPlaybackRequiresUserGesture = false
                loadWithOverviewMode = true
                useWideViewPort = true
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                textZoom = 100
            }

            val launchManager = ApplicationLaunchManager(
                context = this@MainActivity,
                onOpenInternalRoute = { _ -> },
                onNotifyUser = { title, message ->
                    NexoraLogger.warn("Launcher", "$title: $message")
                }
            )
            val androidAppLauncher = AndroidAppLauncher(this@MainActivity)
            val windowCompat = AndroidWindowCompatibility(this@MainActivity)
            val appContainer = safeContainer()
            runCatching {
                appContainer?.runtimeBootstrapper?.primeFromPersistedMetadata()
            }.onFailure { err ->
                NexoraLogger.error("Startup", "primeFromPersistedMetadata gagal (non-fatal)", err)
            }
            if (!runtimeExecutor.isShutdown) {
                runtimeExecutor.execute {
                    runCatching {
                        val cleaned = getSafFileManager().cleanupStaleStagedFiles(getWindowsStagingDir())
                        if (cleaned > 0) {
                            NexoraLogger.info("SAF", "Membersihkan \$cleaned file staging sementara.")
                        }
                    }
                }
            }
            appContainer?.runtimeBootstrapper?.setSnapshotListener { snap ->
                dispatchRuntimeSnapshot(enrichRuntimeSnapshotJson(appContainer, snap.toJsonString()))
            }
            addJavascriptInterface(
                NexoraWebViewBridge(
                    launchManager = launchManager,
                    androidAppLauncher = androidAppLauncher,
                    windowCompat = windowCompat,
                    isInMultiWindow = { isInMultiWindowMode },
                    onStartOverlay = { FloatingDesktopOverlayService.start(this@MainActivity) },
                    onStopOverlay = { FloatingDesktopOverlayService.stop(this@MainActivity) },
                    isOverlayRunning = { FloatingDesktopOverlayService.isRunning },
                    getSavedDisplayScale = { loadSavedDisplayScale() },
                    onSaveDisplayScale = { scale -> saveDisplayScale(scale) },
                    getSavedSystemBarsMode = { loadSavedSystemBarsMode() },
                    onSaveSystemBarsMode = { mode -> saveSystemBarsMode(mode) },
                    getRuntimeDeviceReportProvider = { buildRuntimeDeviceReportJson() },
                    getRuntimeSnapshotProvider = {
                        val raw = appContainer?.runtimeBootstrapper?.snapshot?.value?.toJsonString() ?: "{}"
                        enrichRuntimeSnapshotJson(appContainer, raw)
                    },
                    onInstallBuiltInRuntime = { scheduleRuntimeOperation("install") },
                    onRepairBuiltInRuntime = { scheduleRuntimeOperation("repair") },
                    onUpdateBuiltInRuntime = { scheduleRuntimeOperation("update") },
                    onUninstallBuiltInRuntime = { scheduleRuntimeOperation("uninstall") },
                    onValidateBuiltInRuntime = { scheduleRuntimeOperation("validate") },
                    onDownloadComponentRuntime = { componentId -> scheduleRuntimeComponentRepair(componentId) },
                    onCancelRuntimeOperation = {
                        runCatching {
                            safeContainer()?.runtimeBootstrapper?.cancelActiveOperation()
                            true
                        }.getOrDefault(false)
                    },
                    onRunComponentTestsJson = {
                        runCatching {
                            appContainer?.runtimeComponentTester?.runAll(buildDeviceRuntimeProfile())?.toJsonString()
                                ?: """{"environment":"android_native","passedCount":0,"failedCount":0,"unsupportedCount":0,"allPassed":false,"results":[]}"""
                        }.getOrElse { err ->
                            NexoraLogger.error("Runtime", "runComponentTestsJson gagal", err)
                            """{"environment":"android_native","passedCount":0,"failedCount":1,"unsupportedCount":0,"allPassed":false,"results":[]}"""
                        }
                    },
                    onRunBox64ValidationJson = {
                        runCatching {
                            appContainer?.runtimeComponentTester?.runBox64SmartValidation(
                                profile = buildDeviceRuntimeProfile(),
                                runtimeIsolationEnabled = true,
                                httpsOnlyDownloads = true,
                            )?.toJsonString()
                                ?: """{"environment":"android_native","status":"NEEDS_VALIDATION","statusLabel":"NEEDS VALIDATION","passedCount":0,"failedCount":0,"skippedCount":10,"summary":"Runtime container belum siap.","checks":[],"manualActions":[]}"""
                        }.getOrElse { err ->
                            NexoraLogger.error("Box64", "runBox64ValidationJson gagal", err)
                            val safeMsg = (err.message ?: "unknown error").replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")
                            """{"environment":"android_native","status":"FAILED","statusLabel":"FAILED","passedCount":0,"failedCount":1,"skippedCount":9,"summary":"Error native validator: $safeMsg","checks":[],"manualActions":["Periksa View Logs untuk detail exception native."]}"""
                        }
                    },
                    onRetryBox64TestJson = {
                        runCatching {
                            appContainer?.runtimeComponentTester?.retryBox64Test(buildDeviceRuntimeProfile())?.toJsonObject()?.toString()
                                ?: """{"id":"box64_execution","name":"Box64 Execution Test","componentId":"box64-dynarec","status":"FAILED","detail":"Runtime container belum siap.","durationMs":0}"""
                        }.getOrElse { err ->
                            NexoraLogger.error("Box64", "retryBox64TestJson gagal", err)
                            val safeMsg = (err.message ?: "unknown error").replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")
                            """{"id":"box64_execution","name":"Box64 Execution Test","componentId":"box64-dynarec","status":"FAILED","detail":"Error native retry Box64: $safeMsg","durationMs":0,"stderr":"$safeMsg"}"""
                        }
                    },
                    onRetryWineTestJson = {
                        runCatching {
                            appContainer?.runtimeComponentTester?.retryWineTest(buildDeviceRuntimeProfile())?.toJsonObject()?.toString()
                                ?: """{"id":"wine_executable","name":"Wine Executable Test","componentId":"wine-arm64","status":"FAILED","detail":"Runtime container belum siap.","durationMs":0}"""
                        }.getOrElse { err ->
                            NexoraLogger.error("Wine", "retryWineTestJson gagal", err)
                            val safeMsg = (err.message ?: "unknown error").replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")
                            """{"id":"wine_executable","name":"Wine Executable Test","componentId":"wine-arm64","status":"FAILED","detail":"Error native retry Wine: $safeMsg","durationMs":0,"stderr":"$safeMsg"}"""
                        }
                    },
                    onVerifyRuntimeFilesJson = {
                        runCatching {
                            appContainer?.runtimeComponentTester?.verifyRuntimeFiles(buildDeviceRuntimeProfile())
                                ?: """{"ok":false,"environment":"android_native","summary":"Runtime container belum siap.","files":[]}"""
                        }.getOrElse { err ->
                            NexoraLogger.error("Runtime", "verifyRuntimeFilesJson gagal", err)
                            val safeMsg = (err.message ?: "unknown error").replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"")
                            """{"ok":false,"environment":"android_native","summary":"Error verifikasi file runtime: $safeMsg","files":[]}"""
                        }
                    },
                    onClearRuntimeCache = {
                        runCatching {
                            val bytes = appContainer?.builtInRuntimeRepository?.clearTemporaryCache() ?: 0L
                            NexoraLogger.info("Runtime", "Cache sementara dibersihkan (\${bytes} B).")
                            true
                        }.getOrDefault(false)
                    },
                    onGetRuntimeLogsJson = {
                        runCatching {
                            val lines = appContainer?.builtInRuntimeRepository?.readRecentLogs(80).orEmpty()
                            JSONArray(lines).toString()
                        }.getOrDefault("[]")
                    },
                    onLaunchWindowsExe = { path -> executeWindowsExe(path) },
                    onInspectWindowsPackageJson = { path -> inspectWindowsPackage(path) },
                    onInstallWindowsPackageJson = { path, installId, mode -> installWindowsPackage(path, installId, mode) },
                    onStartWindowsInstallAsync = { path, installId, mode -> startWindowsInstallAsync(path, installId, mode) },
                    onCancelSafStaging = { ref -> cancelSafStaging(ref) },
                    onCancelWindowsInstall = { installId ->
                        val stageCancelled = cancelSafStaging(installId)
                        val procCancelled = safeContainer()?.windowsExeLauncher?.cancelInstall(installId) ?: false
                        stageCancelled || procCancelled
                    },
                    onGetInstalledWindowsAppsJson = { "[]" },
                    isNativeBrowserAvailable = { browserEngine != null },
                    onBrowserSyncViewport = { tabId, url, xCss, yCss, wCss, hCss, visible, desktopMode, zoomPct, cookies ->
                        browserEngine?.syncViewport(tabId, url, xCss, yCss, wCss, hCss, visible, desktopMode, zoomPct, cookies) ?: false
                    },
                    onBrowserNavigate = { tabId, url -> browserEngine?.navigate(tabId, url) ?: false },
                    onFloatingWebNavigate = { tabId, url -> browserEngine?.floatingWebNavigate(tabId, url) ?: false },
                    onBrowserOpenInChrome = { url -> browserEngine?.openInChrome(url) ?: false },
                    onBrowserBack = { tabId -> browserEngine?.goBack(tabId) ?: false },
                    onBrowserForward = { tabId -> browserEngine?.goForward(tabId) ?: false },
                    onBrowserReload = { tabId -> browserEngine?.reload(tabId) ?: false },
                    onBrowserStop = { tabId -> browserEngine?.stop(tabId) ?: false },
                    onBrowserCloseTab = { tabId -> browserEngine?.closeTab(tabId) ?: false },
                    onBrowserHideAll = { browserEngine?.hideAll() ?: false },
                    onBrowserSetZoom = { tabId, zoomPct -> browserEngine?.setZoom(tabId, zoomPct) ?: false },
                    onBrowserSetDesktopMode = { tabId, mode -> browserEngine?.setDesktopMode(tabId, mode) ?: false },
                    onBrowserSetForceDesktopUserAgent = { tabId, enabled -> browserEngine?.setForceDesktopUserAgent(tabId, enabled) ?: false },
                    onBrowserSetDesktopViewportWidth = { tabId, widthPx -> browserEngine?.setDesktopViewportWidth(tabId, widthPx) ?: false },
                    onBrowserSetDefaultDesktopConfig = { mode, forceUa, widthPx, zoomPct ->
                        browserEngine?.setDefaultDesktopConfig(mode, forceUa, widthPx, zoomPct) ?: false
                    },
                    onBrowserSetCookiesEnabled = { enabled -> browserEngine?.setCookiesEnabled(enabled) ?: false },
                    onBrowserSetYouTubeCompatCookies = { enabled -> browserEngine?.setYouTubeCompatCookies(enabled) ?: false },
                    onBrowserClearData = { cache, cookies, history -> browserEngine?.clearBrowsingData(cache, cookies, history) ?: false },
                    onBrowserClearCacheOnly = { browserEngine?.clearCacheOnly() ?: false },
                    onBrowserGetDiagnosticsJson = { browserEngine?.getDiagnosticsJson() ?: "{}" },
                    onBrowserDiagnose = { browserEngine?.diagnoseBrowser() ?: "{}" },
                    onBrowserRepair = { tabId -> browserEngine?.repairBrowser(tabId) ?: false },
                    onBrowserOpenWebViewUpdates = { browserEngine?.openWebViewUpdates() ?: false },
                    onBrowserGetDownloadsJson = { browserEngine?.getDownloadsJson() ?: "[]" },
                    onBrowserStartDownload = { url, fileName, mime -> browserEngine?.startDownload(url, fileName, mime) ?: false },
                    onBrowserOpenDownload = { id -> browserEngine?.openDownload(id) ?: false },
                    onBrowserCancelDownload = { id -> browserEngine?.cancelDownload(id) ?: false },
                    onGetInstalledAndroidAppsJson = {
                        val catalog = appCatalog ?: UniversalAppCatalog(this@MainActivity).also { appCatalog = it }
                        catalog.toJsonString()
                    },
                    onLaunchAndroidAppWithOptions = { pkg, mode, x, y, w, h ->
                        val engine = floatingWindowEngine ?: UniversalFloatingWindowEngine(this@MainActivity).also { floatingWindowEngine = it }
                        engine.launchWithOptions(pkg, mode, x, y, w, h)
                    },
                    onGetAndroidFloatingSessionsJson = {
                        floatingWindowEngine?.getSessionsJson() ?: "[]"
                    },
                    onUpdateAndroidFloatingSession = { pkg, action, x, y, w, h ->
                        floatingWindowEngine?.updateSession(pkg, action, x, y, w, h) ?: false
                    },
                    onOpenAndroidAppSettings = { pkg ->
                        val engine = floatingWindowEngine ?: UniversalFloatingWindowEngine(this@MainActivity).also { floatingWindowEngine = it }
                        engine.openAppInfoSettings(pkg)
                    },
                    onGetConnectedGamepadsJson = { gamepadManager?.getConnectedDevicesJson() ?: "[]" },
                    onGetGamepadCapabilitiesJson = { gamepadManager?.getCapabilitiesJson() ?: "{}" },
                    onGetGamepadProfilesJson = { gamepadProfileStore?.getAllProfilesJson() ?: """{"activeProfileId":"free-fire","profiles":[]}""" },
                    onSaveGamepadProfileJson = { json -> gamepadProfileStore?.saveProfileJson(json) ?: false },
                    onResetGamepadProfile = { id -> gamepadProfileStore?.resetProfile(id) ?: false },
                    onSetActiveGamepadProfile = { id -> gamepadProfileStore?.setActiveProfileId(id) ?: false },
                    onStartGamepadOverlay = { id -> GamepadOverlayService.start(this@MainActivity, id) },
                    onStopGamepadOverlay = { GamepadOverlayService.stop(this@MainActivity) },
                    onIsGamepadOverlayRunning = { GamepadOverlayService.isRunning },
                    onGetGameBoosterTelemetryJson = { buildGameBoosterTelemetryJson() },
                    onOptimizeNexoraMemoryJson = { optimizeNexoraMemoryJson() },
                    onOpenSystemSettings = { target -> openSystemSettingsTarget(target) },
                    onGetAutoApkDetectionJson = { AutoApkDetector().detectDevice().toJsonString() },
                    onDownloadAndInstallAutoApk = { url, name, abi, sha ->
                        downloadAndConfirmAutoApkInstall(url, name, abi, sha)
                    },
                    onLaunchNexoraApp = { relaunchNexoraSelf() },
                    onPickWindowsPackageDocument = { launchSafDocumentPicker() },
                    onPickSafFolderTree = { launchSafTreePicker(downloadsHint = false) },
                    onPickDownloadsFolderTree = { launchSafTreePicker(downloadsHint = true) },
                    onCreateSafDocument = { name, mime -> launchSafCreateDocument(name, mime) },
                    onListPersistedSafUrisJson = { listPersistedSafUrisJson() },
                    onListSafFolderEntriesJson = { treeUri -> listSafFolderEntriesJson(treeUri, true) },
                    onSafCreateFolderJson = { parentUri, name -> safResultToJson(getSafFileManager().createFolder(Uri.parse(parentUri), name)) },
                    onSafRenameDocumentJson = { docUri, name -> safResultToJson(getSafFileManager().renameDocument(Uri.parse(docUri), name)) },
                    onSafDeleteDocumentJson = { docUri -> safDeleteResultToJson(getSafFileManager().deleteDocument(Uri.parse(docUri))) },
                    onSafCopyDocumentJson = { srcUri, destUri, name -> safResultToJson(getSafFileManager().copyDocument(Uri.parse(srcUri), Uri.parse(destUri), name)) },
                    onSafMoveDocumentJson = { srcUri, srcParent, destUri ->
                        val parentParsed = if (srcParent.isNotBlank()) runCatching { Uri.parse(srcParent) }.getOrNull() else null
                        safResultToJson(getSafFileManager().moveDocument(Uri.parse(srcUri), parentParsed, Uri.parse(destUri)))
                    },
                    onSafReadDocumentTextJson = { docUri, maxBytes ->
                        when (val res = getSafFileManager().readDocumentText(Uri.parse(docUri), maxBytes)) {
                            is com.nexora.system.files.SafResult.Success -> JSONObject().put("ok", true).put("content", res.value).toString()
                            is com.nexora.system.files.SafResult.PermissionDenied -> JSONObject().put("ok", false).put("errorCode", "PERMISSION_DENIED").put("message", res.reason).toString()
                            is com.nexora.system.files.SafResult.NotFound -> JSONObject().put("ok", false).put("errorCode", "NOT_FOUND").put("message", res.reason).toString()
                            is com.nexora.system.files.SafResult.InsufficientStorage -> JSONObject().put("ok", false).put("errorCode", "INSUFFICIENT_STORAGE").put("message", res.reason).toString()
                            is com.nexora.system.files.SafResult.IoError -> JSONObject().put("ok", false).put("errorCode", "IO_ERROR").put("message", res.reason).toString()
                        }
                    },
                    onSafOpenDocumentExternal = { docUri, mime -> openSafDocumentExternal(docUri, mime) },
                    onGetSafOnboardingStateJson = { getSafFileManager().getOnboardingStateJson() },
                    onSaveSafOnboardingStateJson = { json -> getSafFileManager().saveOnboardingStateJson(json) },
                    onStageWindowsPackageJson = { uriOrPath -> stageWindowsPackageInternal(uriOrPath, emitEvents = false) },
                    onReleasePersistedSafUri = { uriString ->
                        runCatching {
                            getSafFileManager().releasePersistablePermission(Uri.parse(uriString))
                            true
                        }.getOrDefault(false)
                    },
                    onResetAllSafPermissions = { getSafFileManager().resetAllPermissions() },
                    onCleanupStagedWindowsPackages = {
                        runCatching {
                            getSafFileManager().cleanupStaleStagedFiles(getWindowsStagingDir())
                        }.getOrDefault(0)
                    },
                    onStorageGetLocationsJson = { storageLocationsRepo.getLocationsJson() },
                    onStorageQueryMediaStoreJson = { category, query, sortBy, ascending, limit ->
                        mediaStoreManager.queryCategoryJson(category, query, sortBy, ascending, limit)
                    },
                    onStorageQueryDownloadsJson = { query, sortBy, ascending ->
                        mediaStoreManager.queryDownloadsJson(query, sortBy, ascending)
                    },
                    onStorageListAppPrivateJson = { area, subPath, query, sortBy, ascending ->
                        appPrivateStorageManager.listEntriesJson(area, subPath, query, sortBy, ascending)
                    },
                    onStorageCreateAppPrivateFolderJson = { area, subPath, name ->
                        appPrivateStorageManager.createFolderJson(area, subPath, name)
                    },
                    onStorageDeleteAppPrivateJson = { area, relPath ->
                        appPrivateStorageManager.deleteEntryJson(area, relPath)
                    },
                    onStorageClearAppCacheJson = { appPrivateStorageManager.clearCacheJson() },
                    onStorageRequestMediaPermission = {
                        runCatching {
                            runOnUiThread {
                                mediaPermissionLauncher.launch(mediaStoreManager.getRequiredMediaPermissions())
                            }
                            true
                        }.getOrDefault(false)
                    },
                    onStorageGetMediaPermissionStatusJson = { mediaStoreManager.getPermissionStatusJson() },
                    onStorageGetUsageJson = { appPrivateStorageManager.getUsageJson() },
                    onStorageGetDetailedPermissionsJson = { storageLocationsRepo.getDetailedPermissionsJson() },
                    onStorageDeleteMediaUriJson = { uri -> mediaStoreManager.deleteMediaUriJson(uri) },
                    onOtaGetAppInfoJson = { otaUpdateManager?.getAppInfoJson() ?: "{}" },
                    onOtaGetPrefsJson = {
                        otaUpdateManager?.getPrefsJson()
                            ?: """{"autoCheckUpdates":true,"channel":"stable","lastCheckedAt":"","dismissedVersionCode":-1}"""
                    },
                    onOtaSavePrefsJson = { json -> otaUpdateManager?.savePrefsJson(json) ?: false },
                    onOtaCheckForUpdates = { channel -> otaUpdateManager?.checkForUpdatesAsync(channel) ?: false },
                    onOtaStartDownload = { json -> otaUpdateManager?.startDownloadAsync(json) ?: false },
                    onOtaPauseDownload = { otaUpdateManager?.pauseDownload() ?: false },
                    onOtaResumeDownload = { otaUpdateManager?.resumeDownload() ?: false },
                    onOtaCancelDownload = { otaUpdateManager?.cancelDownload() ?: false },
                    onOtaVerifyAndInstall = { sha, size -> otaUpdateManager?.verifyAndInstallAsync(sha, size) ?: false },
                    onOtaCanRequestPackageInstalls = { otaUpdateManager?.canRequestPackageInstalls() ?: false },
                    onOtaOpenInstallUnknownAppsSettings = { otaUpdateManager?.openInstallUnknownAppsSettings() ?: false },
                    onXgameGetInstalledGamesJson = { xgameManager?.scanInstalledGamesJson() ?: "[]" },
                    onXgameGetExtendedTelemetryJson = { xgameManager?.getExtendedTelemetryJson() ?: "{}" },
                    onXgameSetOverlayEnabled = { enabled ->
                        if (enabled) XGameAssistantOverlayService.start(this@MainActivity)
                        else XGameAssistantOverlayService.stop(this@MainActivity)
                    },
                    onXgameIsOverlayRunning = { XGameAssistantOverlayService.isRunning },
                    onXgameSetMediaVolumePercent = { pct -> xgameManager?.setMediaVolumePercent(pct) ?: false },
                    onXgameSetWindowBrightnessPercent = { pct -> xgameManager?.setWindowBrightnessPercent(this@MainActivity, pct) ?: false },
                    onXgameGetDndAccessStatus = { xgameManager?.hasDndAccess() ?: false },
                    onXgameMeasureNetworkLatencyJson = { xgameManager?.measureNetworkLatencyJson() ?: """{"ok":false,"rttMs":null}""" },
                    onXgameReturnToNexora = { relaunchNexoraSelf() },
                    onKeymapperGetInputDevicesJson = { keymapperInputDevices?.getConnectedDevicesJson() ?: "[]" },
                    onKeymapperGetProfilesJson = { keymapperProfileManager?.loadAllProfilesJson() ?: "[]" },
                    onKeymapperSaveProfilesJson = { json -> keymapperProfileManager?.saveAllProfilesJson(json) ?: false },
                    onKeymapperUpsertProfileJson = { json -> keymapperProfileManager?.upsertProfileJson(json) ?: false },
                    onKeymapperDeleteProfile = { id -> keymapperProfileManager?.deleteProfile(id) ?: false },
                    onKeymapperGetActiveProfileId = { keymapperProfileManager?.getActiveProfileId() ?: "" },
                    onKeymapperSetActiveProfileId = { id -> keymapperProfileManager?.setActiveProfileId(id) ?: false },
                    onKeymapperIsAccessibilityEnabled = { TouchMappingService.isAccessibilityServiceGranted(this@MainActivity) },
                    onKeymapperOpenAccessibilitySettings = { TouchMappingService.openAccessibilitySettings(this@MainActivity) },
                    onKeymapperSetArmed = { armed ->
                        TouchMappingService.keymappingArmed = armed && TouchMappingService.isAccessibilityServiceGranted(this@MainActivity)
                        TouchMappingService.keymappingArmed
                    },
                    onKeymapperEmergencyStop = {
                        TouchMappingService.emergencyDisable()
                        KeymapperOverlayService.stop(this@MainActivity)
                        true
                    },
                    onKeymapperSetOverlayEnabled = { enabled, profileName ->
                        if (enabled) KeymapperOverlayService.start(this@MainActivity, profileName)
                        else KeymapperOverlayService.stop(this@MainActivity)
                    },
                    onKeymapperIsOverlayRunning = { KeymapperOverlayService.isRunning },
                    onKeymapperGetCompatibilityJson = { TouchMappingService.getCompatibilityInfoJson(this@MainActivity) },
                    onKeymapperHasOverlayPermission = { KeymapperOverlayService.hasOverlayPermission(this@MainActivity) },
                    onKeymapperOpenOverlaySettings = { KeymapperOverlayService.openOverlayPermissionSettings(this@MainActivity) },
                    onKeymapperUpdateOverlayConfigJson = { profileJson -> KeymapperOverlayService.updateProfileJson(this@MainActivity, profileJson) },
                    onKeymapperSetOverlayEditMode = { editing -> KeymapperOverlayService.setEditMode(this@MainActivity, editing) },
                    onKeymapperSetOverlayLocked = { locked -> KeymapperOverlayService.setLocked(this@MainActivity, locked) },
                    onPshubGetPpssppStatusJson = { ppssppManager?.getStatusJson() ?: """{"installed":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE","coreMode":"integrated","technicalError":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubRetryCoreInitJson = { ppssppManager?.retryCoreInitializationJson() ?: """{"installed":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE","coreMode":"integrated","errorCode":"jni_failed","technicalError":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubScanFilesJson = { ppssppManager?.scanPpssppFilesJson() ?: """{"installed":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE","coreMode":"integrated","errorCode":"library_missing","technicalError":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubVerifyJniJson = { ppssppManager?.verifyJniLibraryJson() ?: """{"ok":false,"nativeLibLoaded":false,"error":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubVerifyAssetsJson = { ppssppManager?.verifyAssetsJson() ?: """{"ok":false,"apkAssetsPresent":false,"extracted":false,"files":[],"error":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubRepairAssetsJson = { ppssppManager?.repairMissingAssetsJson() ?: """{"ok":false,"repaired":false,"apkAssetsPresent":false,"extracted":false,"files":[],"error":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubRestartCoreJson = { ppssppManager?.restartCoreJson() ?: """{"installed":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE","coreMode":"integrated","errorCode":"core_init_failed","technicalError":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubValidateCoreJson = { ppssppManager?.validateCoreJson() ?: """{"ok":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE","error":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubRunLaunchTestJson = { ppssppManager?.runLaunchTestJson() ?: """{"ok":false,"launchTestPassed":false,"gameLoaded":false,"error":"PpssppIntegrationManager belum diinisialisasi."}""" },
                    onPshubLaunchGameUriJson = { uri, titleOrPkg ->
                        val settingsJson = psHubStore?.getSettingsJson()
                        ppssppManager?.launchGameUri(
                            rawUri = uri,
                            gameTitle = titleOrPkg,
                            settingsJson = settingsJson,
                        ) ?: """{"ok":false,"reason":"unavailable"}"""
                    },
                    onPshubOpenOfficialInstall = { _ -> ppssppManager?.openSourceRepository() ?: false },
                    onPshubOpenPpssppSettings = { ppssppManager?.openCoreSettings() ?: false },
                    onPshubOpenSafFolderPicker = {
                        runCatching {
                            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                                addFlags(
                                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                                        Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                                )
                            }
                            pspTreeLauncher.launch(intent)
                            true
                        }.getOrDefault(false)
                    },
                    onPshubRescanLastFolder = {
                        val lastUri = psHubStore?.getLastTreeUri().orEmpty()
                        if (lastUri.isEmpty()) false
                        else {
                            val scanner = pspScanner ?: PspSafGameScanner(this@MainActivity).also { pspScanner = it }
                            val parsed = runCatching { Uri.parse(lastUri) }.getOrNull()
                            if (parsed == null) false
                            else {
                                if (!runtimeExecutor.isShutdown) {
                                    runtimeExecutor.execute {
                                        val scanJson = scanner.scanFolderTreeJson(parsed, true)
                                        dispatchSafEvent("nexora:pshub-scan-event", scanJson)
                                    }
                                }
                                true
                            }
                        }
                    },
                    onPshubGetLibraryJson = { psHubStore?.getLibraryJson() ?: "[]" },
                    onPshubSaveLibraryJson = { raw -> psHubStore?.saveLibraryJson(raw) ?: false },
                    onPshubGetSettingsJson = { psHubStore?.getSettingsJson() ?: "{}" },
                    onPshubSaveSettingsJson = { raw ->
                        val saved = psHubStore?.saveSettingsJson(raw) ?: false
                        if (saved) PspEmulatorConfig.writeToPspSystemDir(this@MainActivity, raw)
                        saved
                    },
                    onPshubApplyPresetJson = { presetId ->
                        val updated = PspEmulatorConfig.applyPresetToJson(psHubStore?.getSettingsJson(), presetId)
                        psHubStore?.saveSettingsJson(updated)
                        PspEmulatorConfig.writeToPspSystemDir(this@MainActivity, updated)
                        updated
                    },
                    onPshubGetControllerProfileJson = { psHubStore?.getControllerProfileJson() ?: "{}" },
                    onPshubSaveControllerProfileJson = { raw -> psHubStore?.saveControllerProfileJson(raw) ?: false },
                    onPshubGetSaveOverviewJson = { pspSaveManager?.listSaveOverviewJson() ?: """{"ok":false,"saveStates":[],"saveDataFolders":[]}""" },
                    onPshubDeleteSaveState = { fileName -> pspSaveManager?.deleteSaveState(fileName) ?: false },
                    onPshubRequestBackupSaf = {
                        runCatching {
                            pspBackupCreateLauncher.launch("nexora-psp-saves-backup.zip")
                            true
                        }.getOrDefault(false)
                    },
                    onPshubRequestRestoreSaf = {
                        runCatching {
                            pspRestoreOpenLauncher.launch(arrayOf("application/zip"))
                            true
                        }.getOrDefault(false)
                    },
                ),
                "NexoraAndroidBridge"
            )

            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                    val text = "\${consoleMessage.message()} (\${consoleMessage.sourceId()}:\${consoleMessage.lineNumber()})"
                    when (consoleMessage.messageLevel()) {
                        ConsoleMessage.MessageLevel.ERROR -> NexoraLogger.error("WebViewJS", text)
                        ConsoleMessage.MessageLevel.WARNING -> NexoraLogger.warn("WebViewJS", text)
                        else -> NexoraLogger.info("WebViewJS", text)
                    }
                    return super.onConsoleMessage(consoleMessage)
                }

                override fun onShowFileChooser(
                    view: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean = launchSafFileChooser(filePathCallback, fileChooserParams)

                override fun onPermissionRequest(request: PermissionRequest) {
                    request.deny()
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val url = request.url
                    if (url.host == ASSET_HOST) {
                        val direct = assetLoader.shouldInterceptRequest(url)
                        if (direct != null) return direct

                        val path = url.path.orEmpty()
                        if (path.isEmpty() || path == "/" || !path.substringAfterLast('/').contains('.')) {
                            return assetLoader.shouldInterceptRequest(Uri.parse(DESKTOP_ENTRY_URL))
                        }
                    }
                    return null
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val uri = request.url
                    val scheme = uri.scheme?.lowercase().orEmpty()
                    if (uri.host == ASSET_HOST || scheme == "nexora" || scheme == "about") {
                        return false
                    }
                    // Never hijack internal settings/controlpanel/thispc routes into Chrome
                    val path = uri.path?.lowercase().orEmpty()
                    if (path.contains("/settings") || path.contains("/controlpanel") || path.contains("/thispc")) {
                        return true
                    }
                    if (scheme == "https") {
                        runCatching {
                            val extIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                            if (extIntent.resolveActivity(packageManager) != null) {
                                startActivity(extIntent)
                            }
                        }.onFailure { err ->
                            NexoraLogger.warn("WebView", "Gagal membuka tautan eksternal: \${err.message}")
                        }
                    }
                    return true
                }

                override fun onPageFinished(view: WebView, url: String) {
                    super.onPageFinished(view, url)
                    errorOverlay?.visibility = View.GONE
                    injectSafeAreaInsets()
                    val latestSnap = safeContainer()
                        ?.runtimeBootstrapper
                        ?.snapshot
                        ?.value
                        ?.toJsonString()
                    if (!latestSnap.isNullOrBlank()) {
                        dispatchRuntimeSnapshot(latestSnap)
                    }
                    if (!hasReportedFirstFrame) {
                        hasReportedFirstFrame = true
                        val coldMs = NexoraStartupTracker.markFirstFrame(SystemClock.elapsedRealtime())
                        NexoraLogger.info("Startup", "[STARTUP] webview_ready (\${coldMs}ms) dari $url")
                        runCatching { reportFullyDrawn() }
                    }
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError
                ) {
                    super.onReceivedError(view, request, error)
                    val desc = error.description?.toString().orEmpty()
                    NexoraLogger.error("WebView", "Load error (\${error.errorCode}) pada \${request.url}: $desc")
                    if (request.isForMainFrame) {
                        showErrorOverlay("Asset desktop NEXORA gagal dimuat: $desc (\${request.url})")
                    }
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: WebResourceRequest,
                    errorResponse: WebResourceResponse
                ) {
                    super.onReceivedHttpError(view, request, errorResponse)
                    val status = errorResponse.statusCode
                    val reqUrl = request.url?.toString().orEmpty()
                    if (request.isForMainFrame || status >= 400) {
                        NexoraLogger.warn("WebView", "HTTP $status pada $reqUrl")
                    }
                    if (request.isForMainFrame && status >= 400) {
                        showErrorOverlay("Gagal memuat halaman desktop (HTTP $status) dari $reqUrl")
                    }
                }

                override fun onRenderProcessGone(
                    view: WebView,
                    detail: RenderProcessGoneDetail
                ): Boolean {
                    val crashed = runCatching { detail.didCrash() }.getOrDefault(false)
                    val priority = runCatching { detail.rendererPriorityAtExit() }.getOrDefault(-1)
                    val msg = if (crashed) {
                        "Renderer WebView mengalami crash (priority=$priority). Ketuk Muat Ulang Desktop untuk memulihkan sesi."
                    } else {
                        "Renderer WebView dihentikan oleh sistem Android karena memori rendah (priority=$priority). Ketuk Muat Ulang Desktop."
                    }
                    NexoraLogger.error("WebView", "[STARTUP] onRenderProcessGone: didCrash=$crashed priority=$priority")
                    runCatching {
                        (view.parent as? ViewGroup)?.removeView(view)
                        view.removeJavascriptInterface("NexoraAndroidBridge")
                        view.destroy()
                    }
                    if (webView === view) {
                        webView = null
                    }
                    showErrorOverlay(msg, includeCrashReport = true)
                    return true
                }
            }
        }
    }

    private fun buildErrorOverlay(): LinearLayout {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(BACKGROUND_COLOR)
            setPadding(40, 40, 40, 40)
            visibility = View.GONE
        }
        val title = TextView(this).apply {
            text = "NEXORA Desktop Gagal Dimuat"
            setTextColor(AndroidColor.WHITE)
            textSize = 18f
            gravity = Gravity.CENTER
        }
        val message = TextView(this).apply {
            text = "Pastikan APK dibangun dengan asset web dist/ terbaru."
            setTextColor(AndroidColor.parseColor("#CBD5E1"))
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, 12, 0, 16)
        }
        val logText = TextView(this).apply {
            setTextColor(AndroidColor.parseColor("#FCA5A5"))
            textSize = 10f
            typeface = Typeface.MONOSPACE
            setPadding(20, 16, 20, 16)
            setTextIsSelectable(true)
        }
        val logScroll = ScrollView(this).apply {
            setBackgroundColor(AndroidColor.parseColor("#0F172A"))
            addView(logText)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            ).apply {
                bottomMargin = 20
            }
        }
        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        val retry = Button(this).apply {
            text = "Muat Ulang Desktop"
            setOnClickListener {
                errorOverlay?.visibility = View.GONE
                val current = webView
                if (current != null) {
                    current.clearCache(true)
                    loadDesktopUi()
                } else {
                    val rebuilt = runCatching { createDesktopWebView() }
                    val newWeb = rebuilt.getOrNull()
                    if (newWeb != null) {
                        webView = newWeb
                        rootContainer?.addView(
                            newWeb,
                            0,
                            FrameLayout.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                        )
                        loadDesktopUi()
                    } else {
                        val err = rebuilt.exceptionOrNull()
                        showErrorOverlay("WebView masih gagal dimuat: \${err?.message ?: "unknown"}", includeCrashReport = true)
                    }
                }
            }
        }
        val copyLog = Button(this).apply {
            text = "Salin Log"
            setOnClickListener {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                val text = logText.text?.toString().orEmpty()
                if (cm != null && text.isNotBlank()) {
                    cm.setPrimaryClip(ClipData.newPlainText("NEXORA Diagnostic Log", text))
                    Toast.makeText(this@MainActivity, "Log diagnostik disalin.", Toast.LENGTH_SHORT).show()
                }
            }
        }
        val clearLog = Button(this).apply {
            text = "Hapus Log Crash"
            setOnClickListener {
                (application as? NexoraApplication)?.clearLastCrashReport()
                logText.text = NexoraLogger.recentEntries().takeLast(30).joinToString("\\n")
            }
        }
        actionsRow.addView(retry)
        actionsRow.addView(copyLog)
        actionsRow.addView(clearLog)

        errorMessageView = message
        errorLogView = logText
        container.addView(title)
        container.addView(message)
        container.addView(logScroll)
        container.addView(actionsRow)
        return container
    }

    private fun showErrorOverlay(message: String, includeCrashReport: Boolean = false) {
        runOnUiThread {
            errorMessageView?.text = message
            val recentLogs = NexoraLogger.recentEntries().takeLast(30).joinToString("\\n")
            val lastCrash = if (includeCrashReport) (application as? NexoraApplication)?.readLastCrashReport() else null
            errorLogView?.text = buildString {
                appendLine("Build: \${BuildConfig.VERSION_NAME} (\${BuildConfig.VERSION_CODE}) [\${BuildConfig.BUILD_TYPE}]")
                appendLine("ABI  : \${Build.SUPPORTED_ABIS?.joinToString(",").orEmpty()} | API \${Build.VERSION.SDK_INT}")
                if (!lastCrash.isNullOrBlank()) {
                    appendLine()
                    appendLine(lastCrash)
                }
                if (recentLogs.isNotBlank()) {
                    appendLine()
                    appendLine("--- Recent Logs ---")
                    appendLine(recentLogs)
                }
            }
            errorOverlay?.visibility = View.VISIBLE
        }
    }

    private fun clearCacheOnAppUpdate(target: WebView) {
        val prefs = getSharedPreferences("nexora_webview_state", MODE_PRIVATE)
        val lastVersion = prefs.getInt(KEY_LAST_VERSION_CODE, -1)
        if (lastVersion != BuildConfig.VERSION_CODE) {
            target.clearCache(true)
            prefs.edit().putInt(KEY_LAST_VERSION_CODE, BuildConfig.VERSION_CODE).apply()
            NexoraLogger.info(
                "WebView",
                "Cache WebView dibersihkan untuk versionCode=\${BuildConfig.VERSION_CODE}; data runtime permanen di filesDir/nexora-runtime-engine tetap dipertahankan."
            )
        }
    }

    private fun loadDesktopUi() {
        val target = webView ?: return
        val hasIndex = runCatching { assets.open("index.html").use { true } }.getOrDefault(false)
        if (!hasIndex) {
            showErrorOverlay(
                "Asset index.html tidak ditemukan di APK. Jalankan npm run build dan salin dist/ ke app/src/main/assets/ sebelum assembling APK."
            )
            return
        }
        target.loadUrl(DESKTOP_ENTRY_URL)
    }

    private fun injectSafeAreaInsets() {
        val view = webView ?: return
        val density = resources.displayMetrics.density.coerceAtLeast(1f)
        val topCss = String.format(Locale.US, "%.2f", lastInsetTopPx / density)
        val rightCss = String.format(Locale.US, "%.2f", lastInsetRightPx / density)
        val bottomCss = String.format(Locale.US, "%.2f", lastInsetBottomPx / density)
        val leftCss = String.format(Locale.US, "%.2f", lastInsetLeftPx / density)
        val script = "(function(){var s=document.documentElement&&document.documentElement.style;if(!s)return;" +
            "s.setProperty('--nexora-safe-top','\${topCss}px');" +
            "s.setProperty('--nexora-safe-right','\${rightCss}px');" +
            "s.setProperty('--nexora-safe-bottom','\${bottomCss}px');" +
            "s.setProperty('--nexora-safe-left','\${leftCss}px');" +
            "})();"
        view.evaluateJavascript(script, null)
    }

    override fun onResume() {
        super.onResume()
        configureDisplayCutoutAndBars()
        webView?.apply {
            onResume()
            resumeTimers()
        }
        browserEngine?.resumeAll()
        notifyWindowStateChanged()
        val latestSnap = safeContainer()
            ?.runtimeBootstrapper
            ?.snapshot
            ?.value
            ?.toJsonString()
        if (!latestSnap.isNullOrBlank()) {
            dispatchRuntimeSnapshot(latestSnap)
        }
    }

    override fun onPause() {
        browserEngine?.pauseAll()
        webView?.apply {
            onPause()
            pauseTimers()
        }
        super.onPause()
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND ||
            level == android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL
        ) {
            webView?.clearCache(false)
            browserEngine?.trimMemory()
            appCatalog?.clearIconCache()
            NexoraLogger.warn("Memory", "MainActivity onTrimMemory(level=$level): cache RAM WebView dibersihkan (runtime permanen filesDir aman).")
        }
    }

    override fun onMultiWindowModeChanged(isInMultiWindowMode: Boolean, newConfig: Configuration) {
        super.onMultiWindowModeChanged(isInMultiWindowMode, newConfig)
        injectSafeAreaInsets()
        notifyWindowStateChanged(isInMultiWindowMode)
        NexoraLogger.info("Window", "Multi-window mode berubah: isInMultiWindowMode=$isInMultiWindowMode")
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (requestedOrientation != ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE) {
            runCatching { requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE }
        }
        configureDisplayCutoutAndBars()
        injectSafeAreaInsets()
        notifyWindowStateChanged(isInMultiWindowMode)
    }

    private fun loadSavedDisplayScale(): Float {
        val prefs = getSharedPreferences(PREFS_DISPLAY, MODE_PRIVATE)
        val raw = prefs.getFloat(KEY_DISPLAY_SCALE, DEFAULT_DISPLAY_SCALE)
        return if (raw.isFinite()) raw.coerceIn(0.5f, 1.25f) else DEFAULT_DISPLAY_SCALE
    }

    private fun saveDisplayScale(scale: Float): Boolean {
        if (!scale.isFinite()) return false
        val clamped = scale.coerceIn(0.5f, 1.25f)
        getSharedPreferences(PREFS_DISPLAY, MODE_PRIVATE)
            .edit()
            .putFloat(KEY_DISPLAY_SCALE, clamped)
            .apply()
        return true
    }

    private fun loadSavedSystemBarsMode(): String {
        val prefs = getSharedPreferences(PREFS_DISPLAY, MODE_PRIVATE)
        val raw = prefs.getString(KEY_SYSTEM_BARS_MODE, DEFAULT_SYSTEM_BARS_MODE)
            ?.lowercase(Locale.US)
            ?.replace("-", "_")
        return when (raw) {
            MODE_FULLSCREEN -> MODE_FULLSCREEN
            MODE_SHOW_BARS -> MODE_SHOW_BARS
            MODE_AUTO_HIDE_NAV -> MODE_AUTO_HIDE_NAV
            else -> DEFAULT_SYSTEM_BARS_MODE
        }
    }

    private fun saveSystemBarsMode(rawMode: String): Boolean {
        val normalized = when (rawMode.lowercase(Locale.US).replace("-", "_")) {
            MODE_FULLSCREEN -> MODE_FULLSCREEN
            MODE_SHOW_BARS -> MODE_SHOW_BARS
            MODE_AUTO_HIDE_NAV -> MODE_AUTO_HIDE_NAV
            else -> return false
        }
        getSharedPreferences(PREFS_DISPLAY, MODE_PRIVATE)
            .edit()
            .putString(KEY_SYSTEM_BARS_MODE, normalized)
            .apply()
        runOnUiThread {
            configureDisplayCutoutAndBars()
            rootContainer?.let { ViewCompat.requestApplyInsets(it) }
            injectSafeAreaInsets()
            notifyWindowStateChanged(isInMultiWindowMode)
        }
        return true
    }

    private fun notifyWindowStateChanged(multiWindow: Boolean = isInMultiWindowMode) {
        val view = webView ?: return
        val canOverlay = android.provider.Settings.canDrawOverlays(this)
        val overlayActive = FloatingDesktopOverlayService.isRunning
        val savedScale = loadSavedDisplayScale()
        val systemBarsMode = loadSavedSystemBarsMode()
        val navBarHidden = systemBarsMode != MODE_SHOW_BARS
        val script = "(function(){window.dispatchEvent(new CustomEvent('nexora:android-window-state',{detail:{" +
            "multiWindow:$multiWindow,canDrawOverlays:$canOverlay,overlayRunning:$overlayActive,orientation:'landscape',displayScale:$savedScale,systemBarsMode:'$systemBarsMode',navBarHidden:$navBarHidden" +
            "}}));window.dispatchEvent(new CustomEvent('nexora:android-sessions'));})();"
        view.evaluateJavascript(script, null)
    }

    @Suppress("DEPRECATION")
    private fun buildDeviceRuntimeProfile(): DeviceRuntimeProfile {
        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty().filter { it.isNotBlank() }
        val abis64 = Build.SUPPORTED_64_BIT_ABIS?.toList().orEmpty().filter { it.isNotBlank() }
        val abis32 = Build.SUPPORTED_32_BIT_ABIS?.toList().orEmpty().filter { it.isNotBlank() }
        val legacyAbi1 = Build.CPU_ABI.orEmpty()
        val legacyAbi2 = Build.CPU_ABI2.orEmpty()
        val appIs64Bit = runCatching { android.os.Process.is64Bit() }.getOrDefault(false)
        val osHas64 = abis64.isNotEmpty()
        // Build.SUPPORTED_ABIS is authoritative; only consult legacy CPU_ABI/CPU_ABI2 if SUPPORTED_ABIS is empty.
        val cpuHas64 = osHas64 || if (abis.isNotEmpty()) {
            abis.any { it == "arm64-v8a" || it == "x86_64" }
        } else {
            legacyAbi1 == "arm64-v8a" || legacyAbi2 == "arm64-v8a"
        }
        val appContainer = safeContainer()
        val gpuCaps = runCatching { appContainer?.gpuDetector?.detect() }.getOrNull()
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)
        val availBytes = runCatching { StatFs(filesDir.absolutePath).availableBytes }.getOrDefault(0L)
        val vkVersion = if (gpuCaps?.vulkanAvailable == true && gpuCaps.vulkanVersionRaw > 0) {
            gpuCaps.vulkanVersionRaw
        } else {
            0
        }
        val gpuVendor = gpuCaps?.vulkanInfo?.vendor?.ifBlank { gpuCaps.glesInfo.vendor }.orEmpty()
        val gpuRenderer = gpuCaps?.vulkanInfo?.renderer?.ifBlank { gpuCaps.glesInfo.renderer }.orEmpty()
        val primaryAbi = abis.firstOrNull()?.ifBlank { legacyAbi1 } ?: legacyAbi1
        return DeviceRuntimeProfile(
            sdkInt = Build.VERSION.SDK_INT,
            primaryAbi = primaryAbi,
            isArm64OnlyHost = abis.contains("arm64-v8a") && abis32.isEmpty(),
            gpuVendor = gpuVendor,
            gpuRenderer = gpuRenderer,
            vulkanVersion = vkVersion,
            availableStorageBytes = availBytes,
            supportedAbis = abis,
            totalRamBytes = memInfo.totalMem.coerceAtLeast(0L),
            cpuCores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1),
            cpuIs64Bit = cpuHas64,
            osIs64Bit = osHas64,
            appProcessIs64Bit = appIs64Bit,
            supported64BitAbis = abis64,
            supported32BitAbis = abis32,
            legacyCpuAbi = legacyAbi1,
            legacyCpuAbi2 = legacyAbi2,
        )
    }

    private fun buildRuntimeDeviceReportJson(): String {
        val profile = buildDeviceRuntimeProfile()
        val appContainer = safeContainer()
        val decision = appContainer?.runtimeCompatibilityManager?.evaluateDevice(profile)
        val hasVulkanLoader = runCatching { NativeEngineProbe.checkHasVulkanLoader() }.getOrDefault(false)
        val nativeArm64 = runCatching { NativeEngineProbe.checkIsArm64Abi() }.getOrDefault(false)
        val nativeArm32 = runCatching { NativeEngineProbe.checkIsArm32Abi() }.getOrDefault(false)
        val nativeCompiledAbi = runCatching { NativeEngineProbe.checkCompiledAbi() }.getOrDefault("")
        val nativePointerBytes = runCatching { NativeEngineProbe.checkPointerSizeBytes() }.getOrDefault(0)
        val effectiveProcessIs64 = profile.appProcessIs64Bit &&
            !nativeCompiledAbi.equals("armeabi-v7a", ignoreCase = true) &&
            nativePointerBytes != 4
        val appProcessAbi = if (effectiveProcessIs64) "arm64-v8a" else if (nativeCompiledAbi.isNotBlank()) nativeCompiledAbi else "armeabi-v7a"
        val hasArm32Supported = profile.supportedAbis.any {
            it.equals("armeabi-v7a", ignoreCase = true) || it.equals("armeabi", ignoreCase = true)
        } || nativeArm32
        val nativeRuntimeArch = when {
            profile.osIs64Bit && profile.supported64BitAbis.contains("arm64-v8a") && effectiveProcessIs64 -> "arm64-v8a"
            hasArm32Supported -> "armeabi-v7a"
            else -> "unsupported"
        }
        return JSONObject().apply {
            put("sdkInt", profile.sdkInt)
            put("primaryAbi", profile.primaryAbi)
            put("supportedAbis", JSONArray(profile.supportedAbis))
            put("supported64BitAbis", JSONArray(profile.supported64BitAbis))
            put("supported32BitAbis", JSONArray(profile.supported32BitAbis))
            put("legacyCpuAbi", profile.legacyCpuAbi)
            put("legacyCpuAbi2", profile.legacyCpuAbi2)
            put("cpuIs64Bit", profile.cpuIs64Bit)
            put("osIs64Bit", profile.osIs64Bit)
            put("appProcessIs64Bit", effectiveProcessIs64)
            put("appProcessAbi", appProcessAbi)
            put("nativeArm64Probe", nativeArm64)
            put("nativeArm32Probe", nativeArm32)
            put("nativeCompiledAbi", nativeCompiledAbi)
            put("nativePointerSizeBytes", nativePointerBytes)
            put("nativeRuntimeArch", nativeRuntimeArch)
            put("hasVulkanLoader", hasVulkanLoader)
            put("gpuVendor", profile.gpuVendor)
            put("gpuRenderer", profile.gpuRenderer)
            put("vulkanVersionRaw", profile.vulkanVersion)
            put("availableStorageBytes", profile.availableStorageBytes)
            put("totalRamBytes", profile.totalRamBytes)
            put("cpuCores", profile.cpuCores)
            if (decision != null) {
                put("supported", decision.supported)
                put("deviceStatus", decision.deviceStatus.name)
                put("arm64Supported", decision.arm64Supported)
                put("arm32Supported", decision.arm32Supported)
                put("canRunArm64Runtime", decision.canRunArm64Runtime)
                put("compatibilityStatus", decision.compatibilityStatus)
                put("selectedGraphics", decision.selectedGraphics.name)
                put("turnipAllowed", decision.turnipAllowed)
                put("dxvkAllowed", decision.dxvkAllowed)
                put("lowMemoryMode", decision.lowMemoryMode)
                put("reasons", JSONArray(decision.reasons))
                put("warnings", JSONArray(decision.warnings))
                put("alternatives", JSONArray(decision.alternatives))
            }
        }.toString()
    }

    private fun dispatchRuntimeSnapshot(snapshotJson: String) {
        runOnUiThread {
            val view = webView ?: return@runOnUiThread
            val quoted = JSONObject.quote(snapshotJson)
            val script = "(function(){try{window.dispatchEvent(new CustomEvent('nexora:runtime-state',{detail:JSON.parse($quoted)}));}catch(e){}})();"
            view.evaluateJavascript(script, null)
        }
    }

    private fun dispatchBrowserEvent(eventJson: String) {
        runOnUiThread {
            val view = webView ?: return@runOnUiThread
            val quoted = JSONObject.quote(eventJson)
            val script = "(function(){try{window.dispatchEvent(new CustomEvent('nexora:browser-event',{detail:JSON.parse($quoted)}));}catch(e){}})();"
            view.evaluateJavascript(script, null)
        }
    }

    private fun dispatchGamepadEvent(eventJson: String) {
        runOnUiThread {
            val view = webView ?: return@runOnUiThread
            val quoted = JSONObject.quote(eventJson)
            val script = "(function(){try{window.dispatchEvent(new CustomEvent('nexora:gamepad-event',{detail:JSON.parse($quoted)}));}catch(e){}})();"
            view.evaluateJavascript(script, null)
        }
    }

    private fun dispatchKeymapperEvent(eventName: String, eventJson: String) {
        runOnUiThread {
            val view = webView ?: return@runOnUiThread
            val quotedName = JSONObject.quote(eventName)
            val quotedPayload = JSONObject.quote(eventJson)
            val script = "(function(){try{window.dispatchEvent(new CustomEvent($quotedName,{detail:JSON.parse($quotedPayload)}));}catch(e){}})();"
            view.evaluateJavascript(script, null)
        }
    }

    private fun dispatchSafEvent(eventName: String, eventJson: String) {
        runOnUiThread {
            val view = webView ?: return@runOnUiThread
            val quotedName = JSONObject.quote(eventName)
            val quotedPayload = JSONObject.quote(eventJson)
            val script = "(function(){try{window.dispatchEvent(new CustomEvent($quotedName,{detail:JSON.parse($quotedPayload)}));}catch(e){}})();"
            view.evaluateJavascript(script, null)
        }
    }

    private fun dispatchOtaEvent(eventJson: String) {
        runOnUiThread {
            val view = webView ?: return@runOnUiThread
            val quoted = JSONObject.quote(eventJson)
            val script = "(function(){try{window.dispatchEvent(new CustomEvent('nexora:ota-event',{detail:JSON.parse($quoted)}));}catch(e){}})();"
            view.evaluateJavascript(script, null)
        }
    }

    private fun launchSafDocumentPicker(): Boolean = runCatching {
        val saf = getSafFileManager()
        val primaryIntent = saf.buildOpenWindowsDocumentIntent(
            allowMultiple = false,
            includeInitialDownloadsHint = true
        )
        runOnUiThread {
            runCatching { safDocumentLauncher.launch(primaryIntent) }.onFailure { firstErr ->
                NexoraLogger.warn("SAF", "Fallback ACTION_OPEN_DOCUMENT tanpa EXTRA_INITIAL_URI: \${firstErr.message}")
                val fallbackIntent = saf.buildOpenWindowsDocumentIntent(
                    allowMultiple = false,
                    includeInitialDownloadsHint = false
                )
                runCatching { safDocumentLauncher.launch(fallbackIntent) }.onFailure { err ->
                    NexoraLogger.error("SAF", "Gagal membuka ACTION_OPEN_DOCUMENT", err)
                    dispatchSafEvent(
                        "nexora:saf-file-event",
                        JSONObject()
                            .put("status", "error")
                            .put("blockCode", "FILE_ACCESS_DENIED")
                            .put("message", "Pemilih file Android tidak dapat dibuka pada perangkat ini.")
                            .put("detail", err.message ?: err.javaClass.simpleName)
                            .toString()
                    )
                }
            }
        }
        true
    }.getOrElse { err ->
        NexoraLogger.error("SAF", "Tidak dapat membangun intent ACTION_OPEN_DOCUMENT", err)
        false
    }

    private fun launchSafTreePicker(downloadsHint: Boolean = false): Boolean = runCatching {
        val saf = getSafFileManager()
        val intent = if (downloadsHint) saf.buildDownloadsTreeIntent() else saf.buildOpenDocumentTreeIntent()
        runOnUiThread {
            runCatching { safTreeLauncher.launch(intent) }.onFailure { err ->
                NexoraLogger.error("SAF", "Gagal membuka ACTION_OPEN_DOCUMENT_TREE", err)
                dispatchSafEvent(
                    "nexora:saf-folder-event",
                    JSONObject()
                        .put("ok", false)
                        .put("status", "error")
                        .put("errorCode", "PERMISSION_DENIED")
                        .put("message", "Pemilih folder sistem tidak tersedia pada perangkat ini.")
                        .put("entries", JSONArray())
                        .toString()
                )
            }
        }
        true
    }.getOrElse { err ->
        NexoraLogger.error("SAF", "Tidak dapat membangun intent ACTION_OPEN_DOCUMENT_TREE", err)
        false
    }

    private fun launchSafCreateDocument(suggestedName: String, mimeType: String): Boolean = runCatching {
        val intent = getSafFileManager().buildCreateDocumentIntent(suggestedName, mimeType)
        runOnUiThread {
            runCatching { safCreateDocumentLauncher.launch(intent) }.onFailure { err ->
                NexoraLogger.error("SAF", "Gagal membuka ACTION_CREATE_DOCUMENT", err)
            }
        }
        true
    }.getOrDefault(false)

    private fun openSafDocumentExternal(docUri: String, mimeType: String): Boolean = runCatching {
        val uri = Uri.parse(docUri)
        val leafName = uri.lastPathSegment?.substringAfterLast('/')?.lowercase(Locale.US).orEmpty()
        val lowerMime = mimeType.lowercase(Locale.US)
        val isWindowsPkg = leafName.endsWith(".exe") || leafName.endsWith(".msi") ||
            leafName.endsWith(".bat") || leafName.endsWith(".cmd") ||
            lowerMime.contains("msdownload") || lowerMime.contains("ms-installer") ||
            lowerMime.contains("portable-executable") || lowerMime.contains("x-msi")
        if (isWindowsPkg) {
            // Never route Windows executables/installers to Android Package Installer.
            return false
        }
        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mimeType.ifBlank { "*/*" })
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        startActivity(Intent.createChooser(viewIntent, "Buka file dengan..."))
        true
    }.getOrDefault(false)

    private fun safResultToJson(result: com.nexora.system.files.SafResult<com.nexora.system.files.SafEntry>): String =
        when (result) {
            is com.nexora.system.files.SafResult.Success -> JSONObject()
                .put("ok", true)
                .put("uri", result.value.uri.toString())
                .put("name", result.value.name)
                .put("isDirectory", result.value.isDirectory)
                .put("message", "Operasi berhasil: \${result.value.name}")
                .toString()
            is com.nexora.system.files.SafResult.PermissionDenied -> JSONObject()
                .put("ok", false).put("errorCode", "PERMISSION_DENIED").put("message", result.reason).toString()
            is com.nexora.system.files.SafResult.NotFound -> JSONObject()
                .put("ok", false).put("errorCode", "NOT_FOUND").put("message", result.reason).toString()
            is com.nexora.system.files.SafResult.InsufficientStorage -> JSONObject()
                .put("ok", false).put("errorCode", "INSUFFICIENT_STORAGE").put("message", result.reason).toString()
            is com.nexora.system.files.SafResult.IoError -> JSONObject()
                .put("ok", false).put("errorCode", "IO_ERROR").put("message", result.reason).toString()
        }

    private fun safDeleteResultToJson(result: com.nexora.system.files.SafResult<Boolean>): String =
        when (result) {
            is com.nexora.system.files.SafResult.Success -> JSONObject().put("ok", true).put("message", "Item berhasil dihapus.").toString()
            is com.nexora.system.files.SafResult.PermissionDenied -> JSONObject().put("ok", false).put("errorCode", "PERMISSION_DENIED").put("message", result.reason).toString()
            is com.nexora.system.files.SafResult.NotFound -> JSONObject().put("ok", false).put("errorCode", "NOT_FOUND").put("message", result.reason).toString()
            is com.nexora.system.files.SafResult.InsufficientStorage -> JSONObject().put("ok", false).put("errorCode", "INSUFFICIENT_STORAGE").put("message", result.reason).toString()
            is com.nexora.system.files.SafResult.IoError -> JSONObject().put("ok", false).put("errorCode", "IO_ERROR").put("message", result.reason).toString()
        }

    private fun listPersistedSafUrisJson(): String {
        val arr = JSONArray()
        val saf = getSafFileManager()
        saf.listPersistedReadUris().forEach { uri ->
            val meta = saf.readMetadata(uri)
            val isOk = meta is com.nexora.system.files.SafResult.Success
            val item = meta as? com.nexora.system.files.SafResult.Success
            val errReason = when (meta) {
                is com.nexora.system.files.SafResult.PermissionDenied -> meta.reason
                is com.nexora.system.files.SafResult.NotFound -> meta.reason
                is com.nexora.system.files.SafResult.IoError -> meta.reason
                else -> ""
            }
            arr.put(
                JSONObject()
                    .put("uri", uri.toString())
                    .put("name", item?.value?.name ?: (uri.lastPathSegment?.substringAfterLast(':') ?: "Folder SAF"))
                    .put("isDirectory", item?.value?.isDirectory ?: uri.toString().contains("/tree/"))
                    .put("isDownloads", saf.isDownloadsTreeUri(uri))
                    .put("sizeBytes", item?.value?.sizeBytes ?: 0L)
                    .put("accessible", isOk)
                    .put("canRead", item?.value?.canRead ?: isOk)
                    .put("canWrite", saf.hasPersistedWritePermission(uri) || (item?.value?.canWrite ?: false))
                    .put("persisted", true)
                    .put("grantedAtMs", saf.getGrantedTimestampMs(uri))
                    .put("errorReason", errReason)
            )
        }
        return arr.toString()
    }

    private fun listSafFolderEntriesJson(rawTreeUri: String, persisted: Boolean): String {
        val uri = runCatching { Uri.parse(rawTreeUri.trim()) }.getOrNull()
            ?: return JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("errorCode", "FILE_NOT_FOUND")
                .put("message", "File tidak ditemukan.")
                .put("entries", JSONArray())
                .toString()
        val saf = getSafFileManager()
        val treeLabel = uri.lastPathSegment?.substringAfterLast(':')?.substringAfterLast('/') ?: "Folder SAF"
        val isDownloads = saf.isDownloadsTreeUri(uri)
        val canWriteTree = saf.hasPersistedWritePermission(uri)
        return when (val result = saf.listDirectory(uri)) {
            is com.nexora.system.files.SafResult.Success -> {
                val arr = JSONArray()
                result.value.forEach { entry ->
                    arr.put(
                        JSONObject()
                            .put("name", entry.name)
                            .put("uri", entry.uri.toString())
                            .put("parentUri", uri.toString())
                            .put("isDirectory", entry.isDirectory)
                            .put("sizeBytes", entry.sizeBytes)
                            .put("lastModifiedMs", entry.lastModifiedEpochMs)
                            .put("mimeType", entry.mimeType ?: "application/octet-stream")
                            .put("extension", entry.extension)
                            .put("canRead", true)
                            .put("canWrite", canWriteTree)
                            .put("isApk", entry.isApk)
                            .put("isWindowsPackage", entry.isWindowsPackage)
                    )
                }
                JSONObject()
                    .put("ok", true)
                    .put("status", "granted")
                    .put("treeUri", uri.toString())
                    .put("treeLabel", treeLabel)
                    .put("persisted", persisted)
                    .put("canWrite", canWriteTree)
                    .put("isDownloads", isDownloads)
                    .put("message", "Folder berhasil dibuka.")
                    .put("entries", arr)
                    .toString()
            }
            is com.nexora.system.files.SafResult.PermissionDenied -> JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("treeUri", uri.toString())
                .put("errorCode", "FILE_ACCESS_DENIED")
                .put("message", "Izin akses folder diperlukan.")
                .put("reason", result.reason)
                .put("entries", JSONArray())
                .toString()
            is com.nexora.system.files.SafResult.NotFound -> JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("treeUri", uri.toString())
                .put("errorCode", "FILE_NOT_FOUND")
                .put("message", "File tidak ditemukan.")
                .put("reason", result.reason)
                .put("entries", JSONArray())
                .toString()
            is com.nexora.system.files.SafResult.InsufficientStorage -> JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("treeUri", uri.toString())
                .put("errorCode", "INSUFFICIENT_STORAGE")
                .put("message", "Penyimpanan tidak cukup.")
                .put("reason", result.reason)
                .put("entries", JSONArray())
                .toString()
            is com.nexora.system.files.SafResult.IoError -> JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("treeUri", uri.toString())
                .put("errorCode", "IO_ERROR")
                .put("message", "Gagal membaca folder.")
                .put("reason", result.reason)
                .put("entries", JSONArray())
                .toString()
        }
    }

    private fun stageWindowsPackageInternal(rawUriOrPath: String, emitEvents: Boolean): String {
        NexoraLogger.info("WindowsInstaller", "stageWindowsPackageInternal source=\$rawUriOrPath")
        val resolved = resolveSafeWindowsPackageFile(rawUriOrPath, emitProgress = emitEvents)
        val file = resolved.file
        if (file == null) {
            val friendlyMsg = when (resolved.blockCode) {
                "FILE_ACCESS_DENIED" -> "Akses file ditolak."
                "FILE_COPY_FAILED" -> "Gagal menyalin file ke direktori internal."
                "FILE_NOT_FOUND" -> "File tidak ditemukan."
                "INVALID_EXE" -> "File executable tidak valid."
                "INSUFFICIENT_STORAGE" -> "Penyimpanan tidak cukup."
                else -> resolved.reasons.firstOrNull() ?: "File tidak dapat dibuka."
            }
            NexoraLogger.warn("WindowsInstaller", "stage failed blockCode=\${resolved.blockCode} source=\$rawUriOrPath reason=\${resolved.reasons.firstOrNull()}")
            return JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("blockCode", resolved.blockCode)
                .put("message", friendlyMsg)
                .put("reasons", JSONArray(resolved.reasons))
                .put("alternatives", JSONArray(resolved.alternatives))
                .put("sourceUri", rawUriOrPath)
                .toString()
        }
        val canonicalFile = runCatching { file.canonicalFile }.getOrElse { file }
        if (!canonicalFile.exists() || !canonicalFile.isFile || !canonicalFile.canRead() || canonicalFile.length() <= 0L) {
            val code = when {
                !canonicalFile.exists() -> "FILE_NOT_FOUND"
                !canonicalFile.canRead() -> "FILE_ACCESS_DENIED"
                else -> "INVALID_EXE"
            }
            val msg = when (code) {
                "FILE_NOT_FOUND" -> "File tidak ditemukan setelah staging: \${canonicalFile.absolutePath}"
                "FILE_ACCESS_DENIED" -> "Akses file ditolak pada hasil staging: \${canonicalFile.absolutePath}"
                else -> "File hasil staging kosong (0 byte) atau bukan file reguler: \${canonicalFile.absolutePath}"
            }
            NexoraLogger.error("WindowsInstaller", msg)
            return JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("blockCode", code)
                .put("message", msg)
                .put("reasons", JSONArray(listOf(msg)))
                .put("alternatives", JSONArray(listOf("Tekan tombol Pilih File untuk menyalin ulang file melalui Android SAF.")))
                .put("sourceUri", rawUriOrPath)
                .put("stagedPath", canonicalFile.absolutePath)
                .toString()
        }
        val appContainer = safeContainer()
        val infoObj = if (appContainer != null) {
            val info = appContainer.windowsExeLauncher.inspectPackage(canonicalFile)
            val peDetail = appContainer.windowsExeLauncher.inspectPeHeader(canonicalFile)
            NexoraLogger.info(
                "WindowsInstaller",
                "staged OK path=\${canonicalFile.absolutePath} size=\${canonicalFile.length()} kind=\${info.kind.name} family=\${info.installerFamily} arch=\${info.guestArch?.name ?: "UNKNOWN"} peFormat=\${peDetail?.formatLabel ?: "-"}"
            )
            JSONObject()
                .put("kind", info.kind.name)
                .put("installerFamily", info.installerFamily)
                .put("guestArch", info.guestArch?.name ?: "UNKNOWN")
                .put("peFormat", peDetail?.formatLabel ?: JSONObject.NULL)
                .put("machineHex", peDetail?.machineHex ?: JSONObject.NULL)
                .put("isInstaller", info.isInstaller)
                .put("isExecutable", info.isExecutable)
                .put("blockCode", info.blockCode)
                .put("reasons", JSONArray(info.reasons))
        } else {
            null
        }
        return JSONObject()
            .put("ok", true)
            .put("status", "ready")
            .put("message", "File siap dibuka.")
            .put("sourceUri", rawUriOrPath)
            .put("fileName", resolved.displayName ?: canonicalFile.name)
            .put("stagedPath", canonicalFile.absolutePath)
            .put("sizeBytes", canonicalFile.length())
            .put("sha256", resolved.sha256 ?: JSONObject.NULL)
            .put("reusedExisting", resolved.reusedExisting)
            .put("persisted", resolved.persistedPermission)
            .put("inspection", infoObj ?: JSONObject.NULL)
            .toString()
    }

    private fun buildGameBoosterTelemetryJson(): String {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)

        val batteryIntent = runCatching {
            registerReceiver(null, android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        }.getOrNull()
        val level = batteryIntent?.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, -1) ?: -1
        val batteryPct = if (level >= 0 && scale > 0) ((level * 100f) / scale).toInt() else -1
        val status = batteryIntent?.getIntExtra(android.os.BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == android.os.BatteryManager.BATTERY_STATUS_CHARGING ||
            status == android.os.BatteryManager.BATTERY_STATUS_FULL
        val rawTempTenths = batteryIntent?.getIntExtra(android.os.BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
        val batteryTempC = if (rawTempTenths != Int.MIN_VALUE && rawTempTenths > -500 && rawTempTenths < 1200) {
            rawTempTenths / 10.0
        } else {
            null
        }

        val networkJson = runCatching {
            val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
            val network = cm?.activeNetwork
            val caps = if (cm != null && network != null) cm.getNetworkCapabilities(network) else null
            val typeLabel = when {
                caps == null -> "Offline"
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_ETHERNET) -> "Ethernet"
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) -> "Cellular"
                caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN) -> "VPN"
                else -> "Online"
            }
            Triple(
                caps != null,
                typeLabel,
                if (caps != null) {
                    Pair(!caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_NOT_METERED), caps.linkDownstreamBandwidthKbps)
                } else {
                    Pair(null, null)
                }
            )
        }.getOrElse {
            Triple(true, "Unavailable (izin ACCESS_NETWORK_STATE)", Pair(null, null))
        }

        val activeDisplay = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            runCatching { display }.getOrNull()
        } else {
            @Suppress("DEPRECATION")
            runCatching { windowManager.defaultDisplay }.getOrNull()
        }
        val currentHz = activeDisplay?.refreshRate?.toDouble()
        val supportedRates = JSONArray()
        activeDisplay?.supportedModes?.map { it.refreshRate.toInt() }?.distinct()?.sorted()?.forEach { hz ->
            supportedRates.put(hz)
        }
        val metrics = resources.displayMetrics

        return JSONObject().apply {
            put("sdkInt", Build.VERSION.SDK_INT)
            put("cpuCores", Runtime.getRuntime().availableProcessors().coerceAtLeast(1))
            put("ramTotalBytes", memInfo.totalMem.coerceAtLeast(0L))
            put("ramAvailBytes", memInfo.availMem.coerceAtLeast(0L))
            put("lowMemory", memInfo.lowMemory)
            if (batteryPct >= 0) put("batteryPercent", batteryPct) else put("batteryPercent", JSONObject.NULL)
            put("batteryCharging", charging)
            if (batteryTempC != null) put("batteryTempC", batteryTempC) else put("batteryTempC", JSONObject.NULL)
            put("deviceTempC", JSONObject.NULL)
            put("networkOnline", networkJson.first)
            put("networkType", networkJson.second)
            val metered = networkJson.third.first
            val downlink = networkJson.third.second
            if (metered != null) put("networkMetered", metered) else put("networkMetered", JSONObject.NULL)
            if (downlink != null && downlink > 0) put("networkDownlinkKbps", downlink) else put("networkDownlinkKbps", JSONObject.NULL)
            if (currentHz != null && currentHz > 0) put("currentRefreshRateHz", currentHz) else put("currentRefreshRateHz", JSONObject.NULL)
            put("supportedRefreshRatesHz", supportedRates)
            put("resolutionWidth", metrics.widthPixels)
            put("resolutionHeight", metrics.heightPixels)
        }.toString()
    }

    private fun optimizeNexoraMemoryJson(): String {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val before = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(before)
        runOnUiThread {
            runCatching { webView?.clearCache(false) }
            runCatching { browserEngine?.trimMemory() }
            runCatching { appCatalog?.clearIconCache() }
            runCatching { NexoraLogger.trimBuffer() }
        }
        val after = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(after)
        val delta = (after.availMem - before.availMem).coerceAtLeast(0L)
        return JSONObject().apply {
            put("ok", true)
            put("beforeAvailBytes", before.availMem)
            put("afterAvailBytes", after.availMem)
            put("freedHintBytes", delta)
            put("message", "Cache internal WebView, browser, ikon & log Nexora dibersihkan secara aman tanpa mematikan proses sistem.")
        }.toString()
    }

    private fun downloadAndConfirmAutoApkInstall(
        downloadUrl: String,
        rawFileName: String,
        expectedAbi: String,
        expectedSha256: String,
    ): String {
        val detector = AutoApkDetector()
        val report = detector.detectDevice()
        val (abiAllowed, abiReason) = detector.guardApkAbiCompatibility(report, expectedAbi)
        if (!abiAllowed) {
            return JSONObject()
                .put("ok", false)
                .put("status", "incompatible_abi")
                .put("message", abiReason)
                .toString()
        }
        if (!detector.isAllowedDownloadUrl(downloadUrl)) {
            return JSONObject()
                .put("ok", false)
                .put("status", "blocked_url")
                .put("message", "URL download ditolak: wajib HTTPS dari github.com atau *.githubusercontent.com.")
                .toString()
        }
        val safeName = rawFileName.substringAfterLast('/').substringAfterLast('\\\\')
            .replace(Regex("[^\\\\w.-]"), "_")
            .ifBlank { report.selectedApkFileName ?: "NEXORA.apk" }
        val apkDir = File(cacheDir, "auto_apk").apply { mkdirs() }
        val destFile = File(apkDir, safeName)
        if (!destFile.canonicalPath.startsWith(apkDir.canonicalPath + File.separator)) {
            return JSONObject()
                .put("ok", false)
                .put("status", "blocked_path")
                .put("message", "Nama file APK tidak valid.")
                .toString()
        }
        return runCatching {
            val conn = java.net.URL(downloadUrl).openConnection() as java.net.HttpURLConnection
            conn.instanceFollowRedirects = true
            conn.connectTimeout = 15_000
            conn.readTimeout = 60_000
            conn.connect()
            if (!detector.isAllowedDownloadUrl(conn.url.toString())) {
                conn.disconnect()
                error("Redirect download menuju host yang tidak diizinkan.")
            }
            if (conn.responseCode !in 200..299) {
                conn.disconnect()
                error("Download gagal (HTTP \${conn.responseCode}).")
            }
            conn.inputStream.use { input ->
                destFile.outputStream().use { out -> input.copyTo(out) }
            }
            conn.disconnect()
            if (destFile.length() <= 0L) error("File APK kosong (0 byte).")

            // Enforce ZIP/APK PK header check.
            val magic = ByteArray(4)
            destFile.inputStream().use { it.read(magic) }
            val isZip = magic[0] == 0x50.toByte() && magic[1] == 0x4B.toByte() &&
                magic[2] == 0x03.toByte() && magic[3] == 0x04.toByte()
            if (!isZip) {
                destFile.delete()
                error("File bukan arsip APK valid (magic PK tidak ditemukan).")
            }

            // Enforce SHA-256 verification when digest is provided.
            if (expectedSha256.isNotBlank()) {
                val (shaOk, shaDetail) = detector.verifySha256(destFile, expectedSha256)
                if (!shaOk) {
                    destFile.delete()
                    error(shaDetail)
                }
            }

            // Always go through Android PackageInstaller confirmation (never silent install).
            val installer = com.nexora.system.apk.ApkPackageInstallerManager(this@MainActivity)
            if (!installer.canRequestPackageInstalls()) {
                installer.buildUnknownSourcesSettingsIntent()?.let { startActivity(it) }
                return JSONObject()
                    .put("ok", false)
                    .put("status", "permission_required")
                    .put("message", "Izinkan instalasi aplikasi dari sumber ini di Pengaturan Android, lalu coba lagi.")
                    .toString()
            }
            val result = installer.startInstallSession(Uri.fromFile(destFile), safeName, inspector = null)
            result.fold(
                onSuccess = { sessionId ->
                    JSONObject()
                        .put("ok", true)
                        .put("status", "pending_user_confirmation")
                        .put("sessionId", sessionId)
                        .put("message", "Verifikasi selesai. Konfirmasikan instalasi melalui dialog sistem Android.")
                        .toString()
                },
                onFailure = { err ->
                    JSONObject()
                        .put("ok", false)
                        .put("status", "install_failed")
                        .put("message", err.message ?: "Gagal memulai sesi PackageInstaller.")
                        .toString()
                },
            )
        }.getOrElse { err ->
            runCatching { destFile.delete() }
            JSONObject()
                .put("ok", false)
                .put("status", "error")
                .put("message", err.message ?: "Download atau verifikasi APK gagal.")
                .toString()
        }
    }

    private fun relaunchNexoraSelf(): Boolean = runCatching {
        val intent = packageManager.getLaunchIntentForPackage(packageName) ?: return false
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        startActivity(intent)
        true
    }.getOrDefault(false)

    private fun openSystemSettingsTarget(target: String): Boolean {
        val action = when (target.lowercase(Locale.US)) {
            "dnd" -> android.provider.Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS
            "display" -> android.provider.Settings.ACTION_DISPLAY_SETTINGS
            "apps" -> android.provider.Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS
            "wifi" -> android.provider.Settings.ACTION_WIFI_SETTINGS
            "battery" -> android.provider.Settings.ACTION_BATTERY_SAVER_SETTINGS
            else -> android.provider.Settings.ACTION_SETTINGS
        }
        return runCatching {
            val intent = Intent(action).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
            startActivity(intent)
            true
        }.getOrElse { err ->
            NexoraLogger.warn("GameBooster", "Gagal membuka pengaturan Android ($target): \${err.message}")
            false
        }
    }

    /**
     * Intercepts key events through the public [Window.Callback] API instead of overriding
     * androidx.core.app.ComponentActivity.dispatchKeyEvent (annotated with
     * @RestrictTo(LIBRARY_GROUP_PREFIX), which triggers Android Lint RestrictedApi).
     *
     * Delegating via [Window.Callback] observes physical keyboards, navigation keys, keyboard
     * shortcuts, gamepad buttons/D-pad, and external peripherals before a focused WebView can
     * consume them—preserving full input behavior without suppressing Lint.
     */
    private fun installKeyEventCallback() {
        if (originalWindowCallback != null) return
        val baseCallback = window.callback ?: return
        originalWindowCallback = baseCallback
        window.callback = object : Window.Callback by baseCallback {
            override fun dispatchKeyEvent(event: KeyEvent?): Boolean {
                if (event == null) return false
                gamepadManager?.handleKeyEvent(event)
                keymapperKeyboard?.handleKeyEvent(event)
                return baseCallback.dispatchKeyEvent(event)
            }
        }
    }

    override fun onGenericMotionEvent(event: MotionEvent): Boolean {
        gamepadManager?.handleGenericMotionEvent(event)
        keymapperMouse?.handleMotionEvent(event)
        return super.onGenericMotionEvent(event)
    }

    private fun launchSafFileChooser(
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: WebChromeClient.FileChooserParams?
    ): Boolean {
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = filePathCallback
        val intent = runCatching { fileChooserParams?.createIntent() }.getOrNull()
        if (intent == null) {
            fileChooserCallback?.onReceiveValue(null)
            fileChooserCallback = null
            return false
        }
        return runCatching {
            fileChooserLauncher.launch(intent)
            true
        }.getOrElse { err ->
            NexoraLogger.error("WebView", "Gagal membuka file chooser", err)
            fileChooserCallback?.onReceiveValue(null)
            fileChooserCallback = null
            false
        }
    }

    private fun scheduleRuntimeOperation(op: String): Boolean {
        val appContainer = safeContainer() ?: return false
        if (runtimeExecutor.isShutdown) return false
        runtimeExecutor.execute {
            runCatching {
                val bootstrapper = appContainer.runtimeBootstrapper
                val snap = when (op) {
                    "restore" -> bootstrapper.restoreOnStartup(buildDeviceRuntimeProfile())
                    "install" -> bootstrapper.installOrRepairWithProfile(buildDeviceRuntimeProfile(), BootstrapOperationMode.INSTALL)
                    "repair" -> bootstrapper.installOrRepairWithProfile(buildDeviceRuntimeProfile(), BootstrapOperationMode.REPAIR)
                    "update" -> bootstrapper.installOrRepairWithProfile(buildDeviceRuntimeProfile(), BootstrapOperationMode.UPDATE)
                    "validate" -> bootstrapper.validateInstalled(buildDeviceRuntimeProfile())
                    "uninstall" -> bootstrapper.uninstall()
                    else -> bootstrapper.validateInstalled(buildDeviceRuntimeProfile())
                }
                dispatchRuntimeSnapshot(enrichRuntimeSnapshotJson(appContainer, snap.toJsonString()))
            }.onFailure { err ->
                NexoraLogger.error("Runtime", "Operasi runtime '$op' gagal", err)
            }
        }
        return true
    }

    private fun enrichRuntimeSnapshotJson(
        appContainer: com.nexora.desktop.di.NexoraContainer?,
        rawJson: String,
    ): String {
        if (appContainer == null) return rawJson
        return runCatching {
            val obj = JSONObject(rawJson)
            val profile = buildDeviceRuntimeProfile()
            val nativeCompiledAbi = runCatching { NativeEngineProbe.checkCompiledAbi() }.getOrDefault("")
            val nativePointerBytes = runCatching { NativeEngineProbe.checkPointerSizeBytes() }.getOrDefault(0)
            val effectiveProcessIs64 = profile.appProcessIs64Bit &&
                !nativeCompiledAbi.equals("armeabi-v7a", ignoreCase = true) &&
                nativePointerBytes != 4
            val isArmv7Stack = !effectiveProcessIs64 ||
                !profile.osIs64Bit ||
                !profile.supported64BitAbis.contains("arm64-v8a")
            val probe = appContainer.windowsExeLauncher.probeMsiexec(
                isArmv7Stack = isArmv7Stack,
                guestArch = null,
            )
            obj.put("msiexecAvailable", probe.available)
            if (!probe.resolvedPath.isNullOrBlank()) {
                obj.put("msiexecPath", probe.resolvedPath)
            } else {
                obj.put("msiexecPath", JSONObject.NULL)
            }
            obj.toString()
        }.getOrDefault(rawJson)
    }

    private fun scheduleRuntimeComponentRepair(rawComponentId: String): Boolean {
        val componentId = rawComponentId.trim()
        if (componentId.isEmpty() || componentId.contains('\\u0000') || componentId.contains('/') || componentId.contains("..")) {
            return false
        }
        val appContainer = safeContainer() ?: return false
        if (runtimeExecutor.isShutdown) return false
        runtimeExecutor.execute {
            runCatching {
                val snap = appContainer.runtimeBootstrapper.repairSingleComponent(
                    buildDeviceRuntimeProfile(),
                    componentId
                )
                dispatchRuntimeSnapshot(enrichRuntimeSnapshotJson(appContainer, snap.toJsonString()))
            }.onFailure { err ->
                NexoraLogger.error("Runtime", "Perbaikan komponen tunggal '$componentId' gagal", err)
            }
        }
        return true
    }

    private data class ResolvedWindowsPackage(
        val file: File?,
        val blockCode: String = "NONE",
        val reasons: List<String> = emptyList(),
        val alternatives: List<String> = emptyList(),
        val displayName: String? = null,
        val sha256: String? = null,
        val reusedExisting: Boolean = false,
        val persistedPermission: Boolean = false,
    )

    private fun hasSupportedBinaryHeader(file: File): Boolean = runCatching {
        file.inputStream().use { input ->
            val buf = ByteArray(8)
            val read = input.read(buf)
            val isMz = read >= 2 && buf[0] == 'M'.code.toByte() && buf[1] == 'Z'.code.toByte()
            val isOle = read >= 8 &&
                buf[0] == 0xD0.toByte() &&
                buf[1] == 0xCF.toByte() &&
                buf[2] == 0x11.toByte() &&
                buf[3] == 0xE0.toByte() &&
                buf[4] == 0xA1.toByte() &&
                buf[5] == 0xB1.toByte() &&
                buf[6] == 0x1A.toByte() &&
                buf[7] == 0xE1.toByte()
            isMz || isOle
        }
    }.getOrDefault(false)

    private fun isSensitiveInternalPath(canonicalPath: String): Boolean {
        val dataRoot = runCatching { applicationInfo.dataDir?.let { File(it).canonicalPath } }.getOrNull()
        return dataRoot != null && (
            canonicalPath.startsWith("$dataRoot/shared_prefs") ||
                canonicalPath.startsWith("$dataRoot/databases") ||
                canonicalPath.contains("/.staging/") ||
                canonicalPath.contains("/.backup/")
            )
    }

    private fun isAllowedAppPrivatePath(canonicalPath: String): Boolean {
        val filesRoot = runCatching { filesDir.canonicalPath }.getOrNull()
        val cacheRoot = runCatching { cacheDir.canonicalPath }.getOrNull()
        val inFiles = filesRoot != null && canonicalPath.startsWith(filesRoot + File.separator)
        val inCache = cacheRoot != null && canonicalPath.startsWith(cacheRoot + File.separator)
        return (inFiles || inCache) && !isSensitiveInternalPath(canonicalPath)
    }

    private fun cancelSafStaging(ref: String): Boolean {
        val key = ref.trim()
        if (key.isEmpty()) return false
        val flag = activeStagingCancels[key]
        if (flag != null) {
            flag.set(true)
            return true
        }
        return false
    }

    private fun validateStagedPackageFile(
        file: File,
        stagingDir: File = getWindowsStagingDir(),
        cancelFlag: java.util.concurrent.atomic.AtomicBoolean? = null,
    ): Pair<File?, ResolvedWindowsPackage?> {
        val ext = file.name.substringAfterLast('.', "").lowercase(Locale.US)
        if (ext == "zip") {
            return when (val extracted = getSafFileManager().extractZipWindowsPackage(file, stagingDir, cancelFlag)) {
                is com.nexora.system.files.SafResult.Success -> Pair(extracted.value, null)
                is com.nexora.system.files.SafResult.InsufficientStorage -> Pair(
                    null,
                    ResolvedWindowsPackage(
                        file = null,
                        blockCode = "INSUFFICIENT_STORAGE",
                        reasons = listOf(extracted.reason),
                        alternatives = listOf("Kosongkan ruang penyimpanan internal perangkat lalu tekan Coba Lagi."),
                    )
                )
                is com.nexora.system.files.SafResult.PermissionDenied -> Pair(
                    null,
                    ResolvedWindowsPackage(
                        file = null,
                        blockCode = "FILE_ACCESS_DENIED",
                        reasons = listOf(extracted.reason),
                        alternatives = listOf("Pilih arsip ZIP Windows lain yang aman melalui tombol Pilih File."),
                    )
                )
                is com.nexora.system.files.SafResult.NotFound -> Pair(
                    null,
                    ResolvedWindowsPackage(
                        file = null,
                        blockCode = "FILE_NOT_FOUND",
                        reasons = listOf(extracted.reason),
                        alternatives = listOf("Pilih ulang arsip ZIP melalui tombol Pilih File."),
                    )
                )
                is com.nexora.system.files.SafResult.IoError -> Pair(
                    null,
                    ResolvedWindowsPackage(
                        file = null,
                        blockCode = if (extracted.reason.startsWith("CANCELLED:")) "CANCELLED" else "INVALID_FORMAT",
                        reasons = listOf(extracted.reason),
                        alternatives = listOf("Pastikan arsip ZIP tidak rusak dan berisi file .exe, .msi, .bat, atau .cmd."),
                    )
                )
            }
        }
        val allowedExt = ext == "exe" || ext == "msi" || ext == "bat" || ext == "cmd"
        if (!allowedExt && !hasSupportedBinaryHeader(file)) {
            return Pair(
                null,
                ResolvedWindowsPackage(
                    file = null,
                    blockCode = "INVALID_FORMAT",
                    reasons = listOf("Berkas '\${file.name}' tidak berekstensi .exe/.msi/.zip/.bat/.cmd dan header binernya tidak dikenali sebagai PE atau OLE CFB."),
                    alternatives = listOf("Pilih file Windows (.exe, .msi, .zip, .bat, atau .cmd) yang valid melalui tombol Pilih File."),
                )
            )
        }
        return Pair(file, null)
    }

    /**
     * Resolves a Windows package strictly using Android 10+ Storage Access Framework (ContentResolver)
     * and app-private internal storage. Never relies on hardcoded /storage/emulated/0 paths.
     */
    private fun resolveSafeWindowsPackageFile(
        rawPath: String,
        emitProgress: Boolean = false,
        cancelFlag: java.util.concurrent.atomic.AtomicBoolean? = null,
        onStageProgress: ((String, Long, Long) -> Unit)? = null,
    ): ResolvedWindowsPackage {
        val cleaned = rawPath.trim()
        if (cleaned.isEmpty() || cleaned.contains('\\u0000')) {
            return ResolvedWindowsPackage(
                file = null,
                blockCode = "PATH_UNSAFE",
                reasons = listOf("Path atau URI berkas kosong atau mengandung karakter tidak valid."),
                alternatives = listOf("Tekan tombol Pilih File untuk memilih ulang file melalui Android SAF."),
            )
        }
        val normalizedSlashes = cleaned.replace('\\\\', '/')
        if (normalizedSlashes.split('/').any { it == ".." }) {
            return ResolvedWindowsPackage(
                file = null,
                blockCode = "PATH_UNSAFE",
                reasons = listOf("Lokasi berkas mengandung karakter navigasi tidak aman (..)."),
                alternatives = listOf("Tekan tombol Pilih File untuk memilih ulang file langsung dari perangkat."),
            )
        }

        val saf = getSafFileManager()
        val stagingDir = getWindowsStagingDir()

        // 1. Primary path: Android 10+ SAF content:// URI via ContentResolver with atomic staging.
        if (cleaned.startsWith("content://", ignoreCase = true)) {
            val uri = runCatching { Uri.parse(cleaned) }.getOrNull()
                ?: return ResolvedWindowsPackage(
                    file = null,
                    blockCode = "FILE_NOT_FOUND",
                    reasons = listOf("File tidak ditemukan: format URI SAF tidak valid."),
                    alternatives = listOf("Tekan tombol Pilih File atau Buka Folder untuk memilih ulang file."),
                )
            val staged = saf.stageDocumentToInternal(
                uri = uri,
                targetDir = stagingDir,
                onProgress = { stageMsg, copied, total ->
                    onStageProgress?.invoke(stageMsg, copied, total)
                    if (emitProgress) {
                        val pct = if (total > 0L) ((copied * 100L) / total).coerceIn(0L, 100L).toInt() else -1
                        dispatchSafEvent(
                            "nexora:saf-file-event",
                            JSONObject()
                                .put("status", "staging")
                                .put("sourceUri", cleaned)
                                .put("message", stageMsg)
                                .put("bytesCopied", copied)
                                .put("totalBytes", total)
                                .put("percent", pct)
                                .toString()
                        )
                    }
                },
                cancelFlag = cancelFlag,
            )
            return when (staged) {
                is com.nexora.system.files.SafResult.Success -> {
                    val (readyFile, formatErr) = validateStagedPackageFile(staged.value.stagedFile, stagingDir, cancelFlag)
                    if (formatErr != null || readyFile == null) {
                        if (!staged.value.reusedExisting) {
                            runCatching { staged.value.stagedFile.delete() }
                            runCatching { File(stagingDir, "\${staged.value.stagedFile.name}.meta").delete() }
                        }
                        formatErr ?: ResolvedWindowsPackage(
                            file = null,
                            blockCode = "INVALID_FORMAT",
                            reasons = listOf("Berkas gagal divalidasi."),
                        )
                    } else {
                        ResolvedWindowsPackage(
                            file = readyFile,
                            displayName = if (readyFile.name != staged.value.stagedFile.name) readyFile.name else staged.value.displayName,
                            sha256 = staged.value.sha256,
                            reusedExisting = staged.value.reusedExisting,
                            persistedPermission = staged.value.persistedPermission,
                        )
                    }
                }
                is com.nexora.system.files.SafResult.PermissionDenied -> ResolvedWindowsPackage(
                    file = null,
                    blockCode = "FILE_ACCESS_DENIED",
                    reasons = listOf("Akses file ditolak. \${staged.reason}"),
                    alternatives = listOf(
                        "Tekan tombol Pilih File untuk memberikan izin baca Android SAF (ACTION_OPEN_DOCUMENT).",
                        "Tekan tombol Buka Folder untuk memilih folder Downloads/lainnya dan menyimpan izin permanen.",
                    ),
                )
                is com.nexora.system.files.SafResult.NotFound -> ResolvedWindowsPackage(
                    file = null,
                    blockCode = "FILE_NOT_FOUND",
                    reasons = listOf("File tidak ditemukan. \${staged.reason}"),
                    alternatives = listOf(
                        "Pastikan file belum dihapus atau dipindahkan.",
                        "Tekan tombol Pilih File untuk memilih kembali lokasi terbaru file.",
                    ),
                )
                is com.nexora.system.files.SafResult.InsufficientStorage -> ResolvedWindowsPackage(
                    file = null,
                    blockCode = "INSUFFICIENT_STORAGE",
                    reasons = listOf(staged.reason),
                    alternatives = listOf(
                        "Kosongkan ruang penyimpanan internal perangkat atau bersihkan file sementara di Runtime Manager.",
                        "Tekan Coba Lagi setelah ruang penyimpanan mencukupi.",
                    ),
                )
                is com.nexora.system.files.SafResult.IoError -> {
                    val isCancelled = staged.reason.startsWith("CANCELLED:")
                    ResolvedWindowsPackage(
                        file = null,
                        blockCode = if (isCancelled) "CANCELLED" else "FILE_COPY_FAILED",
                        reasons = listOf(staged.reason),
                        alternatives = listOf(
                            if (isCancelled) "Tekan Pilih File jika ingin memulai ulang penyalinan."
                            else "Pastikan file masih utuh dan ruang penyimpanan cukup, lalu tekan Pilih File atau Coba Lagi."
                        ),
                    )
                }
            }
        }

        // 2. Already-staged internal NEXORA path (also handles file:// URIs pointing inside app-private dir).
        val normalizedDirectPath = if (cleaned.startsWith("file://", ignoreCase = true)) {
            runCatching { Uri.parse(cleaned).path }.getOrNull() ?: cleaned.removePrefix("file://").removePrefix("FILE://")
        } else {
            cleaned
        }
        val direct = File(normalizedDirectPath)
        if (direct.isAbsolute) {
            val canonical = runCatching { direct.canonicalFile }.getOrNull()
            if (canonical != null && isAllowedAppPrivatePath(canonical.path)) {
                if (!canonical.exists()) {
                    return ResolvedWindowsPackage(
                        file = null,
                        blockCode = "FILE_NOT_FOUND",
                        reasons = listOf("File tidak ditemukan di direktori internal NEXORA: \${canonical.absolutePath}"),
                        alternatives = listOf("Tekan tombol Pilih File untuk menyalin ulang file melalui SAF."),
                    )
                }
                if (!canonical.isFile) {
                    return ResolvedWindowsPackage(
                        file = null,
                        blockCode = "INVALID_EXE",
                        reasons = listOf("Lokasi yang dipilih adalah folder, bukan file executable."),
                        alternatives = listOf("Pilih file .exe, .msi, .bat, atau .cmd."),
                    )
                }
                if (!canonical.canRead()) {
                    return ResolvedWindowsPackage(
                        file = null,
                        blockCode = "FILE_ACCESS_DENIED",
                        reasons = listOf("Akses file ditolak pada salinan internal NEXORA: \${canonical.absolutePath}"),
                        alternatives = listOf("Tekan tombol Pilih File untuk menyalin ulang file melalui SAF."),
                    )
                }
                if (canonical.length() <= 0L) {
                    return ResolvedWindowsPackage(
                        file = null,
                        blockCode = "INVALID_EXE",
                        reasons = listOf("File hasil salinan internal berukuran 0 byte (kosong/belum selesai disalin): \${canonical.absolutePath}"),
                        alternatives = listOf("Tekan tombol Pilih File untuk menyalin ulang file melalui Android SAF."),
                    )
                }
                val (readyFile, formatErr) = validateStagedPackageFile(canonical, stagingDir, cancelFlag)
                if (formatErr != null || readyFile == null) {
                    return formatErr ?: ResolvedWindowsPackage(
                        file = null,
                        blockCode = "INVALID_FORMAT",
                        reasons = listOf("Berkas gagal divalidasi."),
                    )
                }
                return ResolvedWindowsPackage(file = readyFile, displayName = readyFile.name, reusedExisting = true)
            }
        }

        // 3. Look up by filename inside already-persisted SAF folders (works after app restart).
        val leafName = normalizedSlashes.substringAfterLast('/')
        val persistedMatch = saf.findFileByNameInPersistedTrees(leafName)
        if (persistedMatch != null) {
            return resolveSafeWindowsPackageFile(
                persistedMatch.toString(),
                emitProgress = emitProgress,
                cancelFlag = cancelFlag,
                onStageProgress = onStageProgress,
            )
        }

        // 4. Scoped Storage policy (Android 10+): never rely on hardcoded /storage/emulated/0/ reads.
        val isExternalPath = direct.isAbsolute || normalizedSlashes.contains("Download", ignoreCase = true)
        if (isExternalPath) {
            return ResolvedWindowsPackage(
                file = null,
                blockCode = "FILE_ACCESS_DENIED",
                reasons = listOf(
                    "Akses file ditolak. Android 10+ (Scoped Storage) melarang pembacaan path eksternal secara langsung ('\${cleaned.substringAfterLast('/')}').",
                ),
                alternatives = listOf(
                    "Tekan tombol Pilih File untuk membuka file melalui Android SAF (ACTION_OPEN_DOCUMENT).",
                    "Tekan tombol Buka Folder untuk memberikan izin akses permanen ke folder Downloads.",
                ),
            )
        }

        return ResolvedWindowsPackage(
            file = null,
            blockCode = "FILE_NOT_FOUND",
            reasons = listOf("File tidak ditemukan. File belum dipilih melalui Android SAF."),
            alternatives = listOf(
                "Tekan tombol Pilih File untuk memilih file .exe dari Downloads atau folder lain.",
                "Tekan tombol Buka Folder untuk menjelajahi folder melalui SAF.",
            ),
        )
    }

    private fun inspectWindowsPackage(rawPath: String): String {
        val obj = JSONObject()
        val appContainer = safeContainer()
            ?: return obj.put("kind", "UNSUPPORTED")
                .put("isExecutable", false)
                .put("blockCode", "MISSING_RUNTIME")
                .put("reasons", JSONArray(listOf("Container runtime belum siap.")))
                .toString()
        val resolved = resolveSafeWindowsPackageFile(rawPath)
        val pkgFile = resolved.file
            ?: return obj.put("kind", "UNSUPPORTED")
                .put("isExecutable", false)
                .put("blockCode", resolved.blockCode)
                .put("reasons", JSONArray(resolved.reasons))
                .put("alternatives", JSONArray(resolved.alternatives))
                .toString()
        val info = appContainer.windowsExeLauncher.inspectPackage(pkgFile)
        val peDetail = appContainer.windowsExeLauncher.inspectPeHeader(pkgFile)
        return obj
            .put("fileName", info.fileName)
            .put("filePath", info.filePath)
            .put("sizeBytes", pkgFile.length())
            .put("kind", info.kind.name)
            .put("installerFamily", info.installerFamily)
            .put("guestArch", info.guestArch?.name ?: "UNKNOWN")
            .put("peFormat", peDetail?.formatLabel ?: JSONObject.NULL)
            .put("machineHex", peDetail?.machineHex ?: JSONObject.NULL)
            .put("isInstaller", info.isInstaller)
            .put("isExecutable", info.isExecutable)
            .put("blockCode", info.blockCode)
            .put("msiTemplate", info.msiTemplate ?: JSONObject.NULL)
            .put("msiexecAvailable", info.msiexecAvailable ?: JSONObject.NULL)
            .put("msiexecPath", info.msiexecPath ?: JSONObject.NULL)
            .put("extensionMismatchNote", info.extensionMismatchNote ?: JSONObject.NULL)
            .put("reasons", JSONArray(info.reasons))
            .toString()
    }

    private fun dispatchWindowsInstallEvent(payload: JSONObject) {
        dispatchSafEvent("nexora:windows-install-event", payload.toString())
    }

    private fun startWindowsInstallAsync(rawPath: String, installId: String, mode: String): Boolean {
        if (runtimeExecutor.isShutdown) return false
        val safeInstallId = installId.trim().take(64).ifEmpty { "wininst-default" }
        val safeMode = if (mode.equals("run", ignoreCase = true)) "run" else "install"
        val cancelFlag = java.util.concurrent.atomic.AtomicBoolean(false)
        activeStagingCancels[safeInstallId] = cancelFlag

        runtimeExecutor.execute {
            try {
                dispatchWindowsInstallEvent(
                    JSONObject()
                        .put("installId", safeInstallId)
                        .put("status", "staging")
                        .put("phaseLabel", "Sedang membaca file.")
                        .put("message", "Memvalidasi dan menyalin file melalui Android SAF ke direktori privat NEXORA...")
                        .put("percent", 0)
                )
                val appContainer = safeContainer()
                if (appContainer == null) {
                    dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "blocked")
                            .put("blockCode", "MISSING_RUNTIME")
                            .put("reasons", JSONArray(listOf("Container runtime belum siap.")))
                            .put("alternatives", JSONArray(listOf("Muat ulang aplikasi NEXORA.")))
                    )
                    return@execute
                }
                val resolved = resolveSafeWindowsPackageFile(
                    rawPath = rawPath,
                    emitProgress = false,
                    cancelFlag = cancelFlag,
                    onStageProgress = { msg, copied, total ->
                        val pct = if (total > 0L) ((copied * 100L) / total).coerceIn(0L, 100L).toInt() else -1
                        dispatchWindowsInstallEvent(
                            JSONObject()
                                .put("installId", safeInstallId)
                                .put("status", "staging")
                                .put("phaseLabel", msg)
                                .put("message", msg)
                                .put("bytesCopied", copied)
                                .put("totalBytes", total)
                                .put("percent", pct)
                        )
                    }
                )
                if (cancelFlag.get() || resolved.blockCode == "CANCELLED") {
                    dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "cancelled")
                            .put("phaseLabel", "Dibatalkan")
                            .put("message", "Penyalinan file dibatalkan oleh pengguna.")
                    )
                    return@execute
                }
                val pkgFile = resolved.file
                if (pkgFile == null) {
                    activeStagingCancels.remove(safeInstallId)
                    dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "blocked")
                            .put("blockCode", resolved.blockCode)
                            .put("reasons", JSONArray(resolved.reasons))
                            .put("alternatives", JSONArray(resolved.alternatives))
                    )
                    return@execute
                }

                activeStagingCancels.remove(safeInstallId)
                val canonicalPkg = runCatching { pkgFile.canonicalFile }.getOrElse { pkgFile }
                dispatchWindowsInstallEvent(
                    JSONObject()
                        .put("installId", safeInstallId)
                        .put("status", "installing")
                        .put("phaseLabel", "Memeriksa Wine / Box64...")
                        .put("message", "File siap dibuka. Menjalankan melalui Wine Engine...")
                        .put("sourceUri", rawPath)
                        .put("stagedPath", canonicalPkg.absolutePath)
                        .put("sizeBytes", canonicalPkg.length())
                        .put("sha256", resolved.sha256 ?: JSONObject.NULL)
                        .put("percent", 100)
                        .put("logLine", "[SAF] Sumber: \$rawPath | Staging: \${canonicalPkg.absolutePath} (\${canonicalPkg.length()} byte).")
                )

                val outcome = appContainer.windowsExeLauncher.installOrRunPackage(
                    packageFile = canonicalPkg,
                    profile = buildDeviceRuntimeProfile(),
                    installId = safeInstallId,
                    mode = safeMode,
                    onLogLine = { line ->
                        dispatchWindowsInstallEvent(
                            JSONObject()
                                .put("installId", safeInstallId)
                                .put("status", if (safeMode == "run") "running" else "installing")
                                .put("logLine", line)
                        )
                    }
                )

                when (outcome) {
                    is WindowsInstallOutcome.Installed -> dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "installed")
                            .put("exitCode", outcome.exitCode)
                            .put("installPath", outcome.installPath)
                            .put("containerId", outcome.containerId)
                            .put("guestArch", outcome.guestArch?.name ?: "UNKNOWN")
                            .put("logs", JSONArray(outcome.logs))
                            .put("message", outcome.message)
                    )
                    is WindowsInstallOutcome.Running -> dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "running")
                            .put("pid", outcome.pid)
                            .put("guestArch", outcome.guestArch?.name ?: "UNKNOWN")
                            .put("logs", JSONArray(outcome.logs))
                            .put("message", outcome.message)
                    )
                    is WindowsInstallOutcome.Cancelled -> dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "cancelled")
                            .put("logs", JSONArray(outcome.logs))
                            .put("message", outcome.message)
                    )
                    is WindowsInstallOutcome.Failed -> dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "failed")
                            .put("blockCode", outcome.blockCode)
                            .put("exitCode", outcome.exitCode)
                            .put("logs", JSONArray(outcome.logs))
                            .put("reasons", JSONArray(outcome.reasons))
                            .put("alternatives", JSONArray(outcome.alternatives))
                    )
                    is WindowsInstallOutcome.Blocked -> dispatchWindowsInstallEvent(
                        JSONObject()
                            .put("installId", safeInstallId)
                            .put("status", "blocked")
                            .put("blockCode", outcome.blockCode)
                            .put("guestArch", outcome.guestArch?.name ?: "UNKNOWN")
                            .put("logs", JSONArray(outcome.logs))
                            .put("reasons", JSONArray(outcome.reasons))
                            .put("alternatives", JSONArray(outcome.alternatives))
                    )
                }
            } catch (ex: Exception) {
                dispatchWindowsInstallEvent(
                    JSONObject()
                        .put("installId", safeInstallId)
                        .put("status", "failed")
                        .put("reasons", JSONArray(listOf(ex.message ?: "Kesalahan tidak terduga saat instalasi Windows.")))
                        .put("alternatives", JSONArray(listOf("Periksa log Wine/Box64 lalu tekan Coba Lagi.")))
                )
            } finally {
                activeStagingCancels.remove(safeInstallId)
            }
        }
        return true
    }

    private fun installWindowsPackage(rawPath: String, installId: String, mode: String): String {
        val obj = JSONObject()
        val appContainer = safeContainer()
            ?: return obj.put("status", "blocked")
                .put("blockCode", "MISSING_RUNTIME")
                .put("reasons", JSONArray(listOf("Container runtime belum siap.")))
                .put("alternatives", JSONArray(listOf("Muat ulang aplikasi NEXORA.")))
                .toString()
        val resolved = resolveSafeWindowsPackageFile(rawPath)
        val pkgFile = resolved.file
            ?: return obj.put("status", "blocked")
                .put("blockCode", resolved.blockCode)
                .put("reasons", JSONArray(resolved.reasons))
                .put("alternatives", JSONArray(resolved.alternatives))
                .toString()
        val safeInstallId = installId.trim().take(64).ifEmpty { "wininst-default" }
        val safeMode = if (mode.equals("run", ignoreCase = true)) "run" else "install"
        return when (val res = appContainer.windowsExeLauncher.installOrRunPackage(pkgFile, buildDeviceRuntimeProfile(), safeInstallId, safeMode)) {
            is WindowsInstallOutcome.Installed -> obj
                .put("status", "installed")
                .put("exitCode", res.exitCode)
                .put("installPath", res.installPath)
                .put("containerId", res.containerId)
                .put("guestArch", res.guestArch?.name ?: "UNKNOWN")
                .put("logs", JSONArray(res.logs))
                .put("message", res.message)
                .toString()
            is WindowsInstallOutcome.Running -> obj
                .put("status", "running")
                .put("pid", res.pid)
                .put("guestArch", res.guestArch?.name ?: "UNKNOWN")
                .put("logs", JSONArray(res.logs))
                .put("message", res.message)
                .toString()
            is WindowsInstallOutcome.Cancelled -> obj
                .put("status", "cancelled")
                .put("logs", JSONArray(res.logs))
                .put("message", res.message)
                .toString()
            is WindowsInstallOutcome.Failed -> obj
                .put("status", "failed")
                .put("blockCode", res.blockCode)
                .put("exitCode", res.exitCode)
                .put("logs", JSONArray(res.logs))
                .put("reasons", JSONArray(res.reasons))
                .put("alternatives", JSONArray(res.alternatives))
                .toString()
            is WindowsInstallOutcome.Blocked -> obj
                .put("status", "blocked")
                .put("blockCode", res.blockCode)
                .put("guestArch", res.guestArch?.name ?: "UNKNOWN")
                .put("logs", JSONArray(res.logs))
                .put("reasons", JSONArray(res.reasons))
                .put("alternatives", JSONArray(res.alternatives))
                .toString()
        }
    }

    private fun executeWindowsExe(rawPath: String): String {
        val obj = JSONObject()
        val appContainer = safeContainer()
        if (appContainer == null) {
            return obj.put("status", "blocked")
                .put("blockCode", "MISSING_RUNTIME")
                .put("reasons", JSONArray(listOf("Container runtime belum siap.")))
                .put("alternatives", JSONArray(listOf("Muat ulang aplikasi NEXORA.")))
                .toString()
        }
        val resolved = resolveSafeWindowsPackageFile(rawPath)
        val exeFile = resolved.file
            ?: return obj.put("status", "blocked")
                .put("blockCode", resolved.blockCode)
                .put("reasons", JSONArray(resolved.reasons))
                .put("alternatives", JSONArray(resolved.alternatives))
                .toString()
        return when (val res = appContainer.windowsExeLauncher.launch(exeFile, buildDeviceRuntimeProfile())) {
            is ExeLaunchResult.Launched -> obj
                .put("status", "launched")
                .put("pid", res.pid)
                .put("guestArch", res.guestArch.name)
                .toString()
            is ExeLaunchResult.Prepared -> obj
                .put("status", "prepared")
                .put("guestArch", res.guestArch.name)
                .put("graphicsBackend", res.graphicsBackend.name)
                .put("lowMemoryMode", res.lowMemoryMode)
                .toString()
            is ExeLaunchResult.Blocked -> obj
                .put("status", "blocked")
                .put("guestArch", res.guestArch?.name ?: "UNKNOWN")
                .put("reasons", JSONArray(res.reasons))
                .put("alternatives", JSONArray(res.alternatives))
                .toString()
        }
    }

    override fun onDestroy() {
        safeContainer()?.windowsExeLauncher?.cancelAllInstalls()
        safeContainer()?.runtimeBootstrapper?.setSnapshotListener(null)
        runtimeExecutor.shutdownNow()
        fileChooserCallback?.onReceiveValue(null)
        fileChooserCallback = null
        browserEngine?.destroyAll()
        browserEngine = null
        originalWindowCallback?.let { base ->
            if (window.callback !== base) {
                window.callback = base
            }
        }
        originalWindowCallback = null
        gamepadManager?.stopListening()
        gamepadManager = null
        gamepadProfileStore = null
        xgameManager = null
        keymapperInputDevices?.stopListening()
        keymapperInputDevices = null
        keymapperKeyboard?.clearPressed()
        keymapperKeyboard = null
        keymapperMouse?.resetTracking()
        keymapperMouse = null
        keymapperProfileManager = null
        ppssppManager = null
        pspScanner = null
        psHubStore = null
        otaUpdateManager?.dispose()
        otaUpdateManager = null
        browserContainer = null
        fullscreenVideoContainer = null
        webView?.apply {
            stopLoading()
            removeJavascriptInterface("NexoraAndroidBridge")
            destroy()
        }
        webView = null
        super.onDestroy()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            configureDisplayCutoutAndBars()
            rootContainer?.let { ViewCompat.requestApplyInsets(it) }
        }
    }

    @Suppress("DEPRECATION")
    private fun configureDisplayCutoutAndBars() {
        val mode = loadSavedSystemBarsMode()
        val hideNavBar = mode != MODE_SHOW_BARS
        val hideStatusBar = mode != MODE_SHOW_BARS

        runCatching {
            val lp = window.attributes
            lp.layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
            } else {
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
            window.attributes = lp
        }.onFailure { err ->
            NexoraLogger.warn("Startup", "layoutInDisplayCutoutMode dilewati: \${err.message}")
        }

        runCatching {
            window.isStatusBarContrastEnforced = false
            window.isNavigationBarContrastEnforced = false
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            runCatching {
                val platformController = window.insetsController
                if (platformController != null) {
                    platformController.systemBarsBehavior =
                        android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    if (hideNavBar) {
                        platformController.hide(android.view.WindowInsets.Type.navigationBars())
                    } else {
                        platformController.show(android.view.WindowInsets.Type.navigationBars())
                    }
                    if (hideStatusBar) {
                        platformController.hide(android.view.WindowInsets.Type.statusBars())
                    } else {
                        platformController.show(android.view.WindowInsets.Type.statusBars())
                    }
                }
            }
            runCatching {
                val compatController = WindowCompat.getInsetsController(window, window.decorView)
                compatController.systemBarsBehavior =
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                if (hideNavBar) {
                    compatController.hide(WindowInsetsCompat.Type.navigationBars())
                } else {
                    compatController.show(WindowInsetsCompat.Type.navigationBars())
                }
                if (hideStatusBar) {
                    compatController.hide(WindowInsetsCompat.Type.statusBars())
                } else {
                    compatController.show(WindowInsetsCompat.Type.statusBars())
                }
            }
        } else {
            // Android 10 (API 29) legacy Immersive Sticky fallback
            runCatching {
                val baseFlags =
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                window.decorView.systemUiVisibility = if (hideNavBar || hideStatusBar) {
                    baseFlags or
                        (if (hideNavBar) View.SYSTEM_UI_FLAG_HIDE_NAVIGATION else 0) or
                        (if (hideStatusBar) View.SYSTEM_UI_FLAG_FULLSCREEN else 0) or
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                } else {
                    baseFlags
                }
            }
        }
    }

    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val DESKTOP_ENTRY_URL = "https://\$ASSET_HOST/index.html"
        private const val KEY_LAST_VERSION_CODE = "last_loaded_version_code"
        private const val PREFS_DISPLAY = "nexora_display_prefs"
        private const val KEY_DISPLAY_SCALE = "display_scale"
        private const val KEY_SYSTEM_BARS_MODE = "system_bars_mode"
        private const val MODE_AUTO_HIDE_NAV = "auto_hide_nav"
        private const val MODE_FULLSCREEN = "fullscreen"
        private const val MODE_SHOW_BARS = "show_bars"
        private const val DEFAULT_SYSTEM_BARS_MODE = MODE_AUTO_HIDE_NAV
        private const val DEFAULT_DISPLAY_SCALE = 0.75f
        private val BACKGROUND_COLOR = AndroidColor.parseColor("#050A1F")
    }
}
`,
  },
  {
    path: 'core/windowmanager/build.gradle.kts',
    module: ':core:windowmanager',
    language: 'gradle',
    description: 'Build script modul mesin window manager internal.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.nexora.windowmanager"
    compileSdk = 35

    defaultConfig {
        minSdk = 29
        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(libs.kotlinx.coroutines.android)
    testImplementation(libs.junit)
}
`,
  },
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowManagerEngine.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description: 'Mesin window manager internal Stage 3 (drag, 8-edge resize, snap left/right/max, restore, focus, z-order, Alt+Tab, lifecycle, persistence).',
    content: `package com.nexora.windowmanager

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlin.math.max
import kotlin.math.min

enum class SnapZone { NONE, LEFT, RIGHT, MAXIMIZED }

enum class ResizeEdge {
    NORTH, SOUTH, EAST, WEST,
    NORTH_EAST, NORTH_WEST, SOUTH_EAST, SOUTH_WEST
}

enum class WindowLifecycleState { CREATED, RESUMED, PAUSED, MINIMIZED, CLOSED }

data class WindowRect(
    val x: Float,
    val y: Float,
    val width: Float,
    val height: Float
)

data class DesktopWindowState(
    val id: String,
    val appId: String,
    val title: String,
    val rect: WindowRect,
    val restoreRect: WindowRect,
    val isMinimized: Boolean = false,
    val snapZone: SnapZone = SnapZone.NONE,
    val zIndex: Int = 1,
    val lifecycleState: WindowLifecycleState = WindowLifecycleState.RESUMED
)

class WindowManagerEngine(
    private var taskbarHeightPx: Float = 56f,
    private var minWidthPx: Float = 320f,
    private var minHeightPx: Float = 220f
) {
    private val _windows = MutableStateFlow<List<DesktopWindowState>>(emptyList())
    val windows: StateFlow<List<DesktopWindowState>> = _windows.asStateFlow()

    private val _activeWindowId = MutableStateFlow<String?>(null)
    val activeWindowId: StateFlow<String?> = _activeWindowId.asStateFlow()

    private var hostResumed: Boolean = true
    private var compactPortraitOverride: Boolean? = null

    fun updateViewportMetrics(
        taskbarHeightPx: Float,
        minWidthPx: Float = this.minWidthPx,
        minHeightPx: Float = this.minHeightPx,
        compactPortrait: Boolean? = null
    ) {
        this.taskbarHeightPx = max(0f, taskbarHeightPx)
        this.minWidthPx = max(120f, minWidthPx)
        this.minHeightPx = max(120f, minHeightPx)
        this.compactPortraitOverride = compactPortrait
    }

    private fun isCompactPortrait(viewportW: Float, viewportH: Float): Boolean =
        compactPortraitOverride ?: (viewportW < viewportH && viewportW < 720f)

    fun openOrFocus(
        id: String,
        appId: String,
        title: String,
        viewportW: Float,
        viewportH: Float,
        preferredW: Float = 720f,
        preferredH: Float = 460f
    ) {
        updateWindows { current ->
            val nextZ = (current.maxOfOrNull { it.zIndex } ?: 0) + 1
            val existing = current.find { it.id == id }
            if (existing != null) {
                current.map {
                    if (it.id == id) it.copy(isMinimized = false, zIndex = nextZ) else it
                }
            } else {
                val usableH = max(min(minHeightPx, viewportH), viewportH - taskbarHeightPx)
                val offset = (current.size % 6) * 28f
                val isPortrait = isCompactPortrait(viewportW, viewportH)
                val defaultW = if (isPortrait) min(preferredW, viewportW * 0.92f) else preferredW
                val defaultH = if (isPortrait) min(preferredH, usableH * 0.70f) else preferredH
                val targetRect = clampRect(
                    WindowRect(
                        x = ((viewportW - defaultW) / 2f) + offset - 24f,
                        y = ((usableH - defaultH) / 2f) + offset - 18f,
                        width = defaultW,
                        height = defaultH
                    ),
                    viewportW,
                    viewportH
                )
                current + DesktopWindowState(
                    id = id,
                    appId = appId,
                    title = title,
                    rect = targetRect,
                    restoreRect = targetRect,
                    snapZone = SnapZone.NONE,
                    zIndex = nextZ
                )
            }
        }
    }

    fun restoreState(persisted: List<DesktopWindowState>, viewportW: Float, viewportH: Float) {
        updateWindows {
            persisted
                .distinctBy { it.id }
                .map { w ->
                    val safeRestore = clampRect(w.restoreRect, viewportW, viewportH)
                    val usableH = max(min(minHeightPx, viewportH), viewportH - taskbarHeightPx)
                    val safeRect = when (w.snapZone) {
                        SnapZone.NONE -> clampRect(w.rect, viewportW, viewportH)
                        SnapZone.MAXIMIZED -> WindowRect(0f, 0f, viewportW, usableH)
                        SnapZone.LEFT -> WindowRect(0f, 0f, viewportW / 2f, usableH)
                        SnapZone.RIGHT -> WindowRect(viewportW / 2f, 0f, viewportW / 2f, usableH)
                    }
                    w.copy(rect = safeRect, restoreRect = safeRestore)
                }
        }
    }

    fun focus(id: String) {
        updateWindows { current ->
            val nextZ = (current.maxOfOrNull { it.zIndex } ?: 0) + 1
            current.map { if (it.id == id) it.copy(isMinimized = false, zIndex = nextZ) else it }
        }
    }

    fun toggleTaskbarWindow(id: String) {
        val currentActive = _activeWindowId.value
        val target = _windows.value.find { it.id == id } ?: return
        when {
            target.isMinimized -> focus(id)
            currentActive == id -> minimize(id)
            else -> focus(id)
        }
    }

    fun minimize(id: String) {
        updateWindows { current ->
            current.map { if (it.id == id) it.copy(isMinimized = true) else it }
        }
    }

    fun minimizeAll() {
        updateWindows { current -> current.map { it.copy(isMinimized = true) } }
    }

    fun restoreAll() {
        updateWindows { current -> current.map { it.copy(isMinimized = false) } }
    }

    fun restore(id: String, viewportW: Float, viewportH: Float) {
        updateWindows { current ->
            val nextZ = (current.maxOfOrNull { it.zIndex } ?: 0) + 1
            current.map { w ->
                if (w.id != id) w
                else if (w.isMinimized) {
                    w.copy(isMinimized = false, zIndex = nextZ)
                } else {
                    w.copy(
                        snapZone = SnapZone.NONE,
                        rect = clampRect(w.restoreRect, viewportW, viewportH),
                        zIndex = nextZ
                    )
                }
            }
        }
    }

    fun toggleMaximize(id: String, viewportW: Float, viewportH: Float) {
        val win = _windows.value.find { it.id == id } ?: return
        val nextZone = if (win.snapZone == SnapZone.MAXIMIZED) SnapZone.NONE else SnapZone.MAXIMIZED
        snap(id, nextZone, viewportW, viewportH)
    }

    fun close(id: String) {
        updateWindows { current -> current.filterNot { it.id == id } }
    }

    fun closeActive() {
        val id = _activeWindowId.value ?: return
        close(id)
    }

    fun cycleFocus(reverse: Boolean = false): String? {
        var focused: String? = null
        updateWindows { current ->
            if (current.isEmpty()) return@updateWindows current
            val ordered = current.sortedByDescending { it.zIndex }
            val currentIdx = ordered.indexOfFirst { it.id == _activeWindowId.value }
            val targetIdx = when {
                currentIdx == -1 -> 0
                reverse -> (currentIdx - 1 + ordered.size) % ordered.size
                else -> (currentIdx + 1) % ordered.size
            }
            val target = ordered[targetIdx]
            focused = target.id
            val nextZ = (current.maxOfOrNull { it.zIndex } ?: 0) + 1
            current.map {
                if (it.id == target.id) it.copy(isMinimized = false, zIndex = nextZ) else it
            }
        }
        return focused
    }

    fun moveBy(id: String, dx: Float, dy: Float, viewportW: Float, viewportH: Float) {
        updateWindows { current ->
            val usableH = max(min(minHeightPx, viewportH), viewportH - taskbarHeightPx)
            current.map { w ->
                if (w.id != id) w
                else {
                    val base = if (w.snapZone != SnapZone.NONE) w.restoreRect else w.rect
                    val next = base.copy(
                        x = (base.x + dx).coerceIn(-base.width + 120f, max(0f, viewportW - 120f)),
                        y = (base.y + dy).coerceIn(0f, max(0f, usableH - 40f))
                    )
                    w.copy(rect = next, restoreRect = next, snapZone = SnapZone.NONE)
                }
            }
        }
    }

    fun resizeTo(id: String, nextWidth: Float, nextHeight: Float, viewportW: Float, viewportH: Float) {
        updateWindows { current ->
            current.map { w ->
                if (w.id != id) w
                else {
                    val clamped = clampRect(
                        w.rect.copy(width = nextWidth, height = nextHeight),
                        viewportW,
                        viewportH
                    )
                    w.copy(rect = clamped, restoreRect = clamped, snapZone = SnapZone.NONE)
                }
            }
        }
    }

    fun resizeFromEdge(
        id: String,
        edge: ResizeEdge,
        dx: Float,
        dy: Float,
        viewportW: Float,
        viewportH: Float
    ) {
        updateWindows { current ->
            val usableH = max(min(minHeightPx, viewportH), viewportH - taskbarHeightPx)
            val safeMinW = min(minWidthPx, viewportW)
            val safeMinH = min(minHeightPx, usableH)
            current.map { w ->
                if (w.id != id) w
                else {
                    var left = w.rect.x
                    var right = w.rect.x + w.rect.width
                    var top = w.rect.y
                    var bottom = w.rect.y + w.rect.height

                    when (edge) {
                        ResizeEdge.WEST, ResizeEdge.NORTH_WEST, ResizeEdge.SOUTH_WEST ->
                            left = (left + dx).coerceIn(0f, right - safeMinW)
                        ResizeEdge.EAST, ResizeEdge.NORTH_EAST, ResizeEdge.SOUTH_EAST ->
                            right = (right + dx).coerceIn(left + safeMinW, viewportW)
                        else -> Unit
                    }
                    when (edge) {
                        ResizeEdge.NORTH, ResizeEdge.NORTH_WEST, ResizeEdge.NORTH_EAST ->
                            top = (top + dy).coerceIn(0f, bottom - safeMinH)
                        ResizeEdge.SOUTH, ResizeEdge.SOUTH_WEST, ResizeEdge.SOUTH_EAST ->
                            bottom = (bottom + dy).coerceIn(top + safeMinH, usableH)
                        else -> Unit
                    }

                    val next = WindowRect(left, top, right - left, bottom - top)
                    w.copy(rect = next, restoreRect = next, snapZone = SnapZone.NONE)
                }
            }
        }
    }

    fun snap(id: String, zone: SnapZone, viewportW: Float, viewportH: Float) {
        updateWindows { current ->
            val nextZ = (current.maxOfOrNull { it.zIndex } ?: 0) + 1
            val usableH = max(min(minHeightPx, viewportH), viewportH - taskbarHeightPx)
            current.map { w ->
                if (w.id != id) w
                else {
                    val saved = if (w.snapZone == SnapZone.NONE) w.rect else w.restoreRect
                    val target = when (zone) {
                        SnapZone.MAXIMIZED -> WindowRect(0f, 0f, viewportW, usableH)
                        SnapZone.LEFT -> WindowRect(0f, 0f, viewportW / 2f, usableH)
                        SnapZone.RIGHT -> WindowRect(viewportW / 2f, 0f, viewportW / 2f, usableH)
                        SnapZone.NONE -> clampRect(saved, viewportW, viewportH)
                    }
                    w.copy(rect = target, restoreRect = saved, snapZone = zone, zIndex = nextZ, isMinimized = false)
                }
            }
        }
    }

    fun detectSnapPreviewZone(pointerX: Float, pointerY: Float, viewportW: Float): SnapZone? {
        if (compactPortraitOverride == true || (compactPortraitOverride == null && viewportW < 720f)) return null
        return when {
            pointerX <= 20f -> SnapZone.LEFT
            pointerX >= viewportW - 20f -> SnapZone.RIGHT
            pointerY <= 14f -> SnapZone.MAXIMIZED
            else -> null
        }
    }

    fun onViewportChanged(viewportW: Float, viewportH: Float) {
        updateWindows { current ->
            val usableH = max(min(minHeightPx, viewportH), viewportH - taskbarHeightPx)
            val isPortrait = isCompactPortrait(viewportW, viewportH)
            current.map { w ->
                when (w.snapZone) {
                    SnapZone.MAXIMIZED -> w.copy(rect = WindowRect(0f, 0f, viewportW, usableH))
                    SnapZone.LEFT, SnapZone.RIGHT -> {
                        if (isPortrait) {
                            val clamped = clampRect(w.restoreRect, viewportW, viewportH)
                            w.copy(snapZone = SnapZone.NONE, rect = clamped, restoreRect = clamped)
                        } else if (w.snapZone == SnapZone.LEFT) {
                            w.copy(rect = WindowRect(0f, 0f, viewportW / 2f, usableH))
                        } else {
                            w.copy(rect = WindowRect(viewportW / 2f, 0f, viewportW / 2f, usableH))
                        }
                    }
                    SnapZone.NONE -> {
                        val clamped = clampRect(w.rect, viewportW, viewportH)
                        w.copy(rect = clamped, restoreRect = clamped)
                    }
                }
            }
        }
    }

    fun onHostPause() {
        hostResumed = false
        updateWindows { it }
    }

    fun onHostResume() {
        hostResumed = true
        updateWindows { it }
    }

    private fun updateWindows(transform: (List<DesktopWindowState>) -> List<DesktopWindowState>) {
        var topVisible: String? = null
        _windows.update { current ->
            val next = transform(current)
            val resolvedTop = next.filterNot { it.isMinimized }.maxByOrNull { it.zIndex }?.id
            topVisible = resolvedTop
            next.map { win ->
                val lc = when {
                    win.isMinimized -> WindowLifecycleState.MINIMIZED
                    !hostResumed -> WindowLifecycleState.PAUSED
                    win.id == resolvedTop -> WindowLifecycleState.RESUMED
                    else -> WindowLifecycleState.PAUSED
                }
                win.copy(lifecycleState = lc)
            }
        }
        _activeWindowId.value = topVisible
    }

    private fun clampRect(rect: WindowRect, viewportW: Float, viewportH: Float): WindowRect {
        val usableH = max(min(minHeightPx, viewportH), viewportH - taskbarHeightPx)
        val safeMinW = min(minWidthPx, viewportW)
        val safeMinH = min(minHeightPx, usableH)
        val w = min(viewportW, max(safeMinW, rect.width))
        val h = min(usableH, max(safeMinH, rect.height))
        val x = rect.x.coerceIn(0f, max(0f, viewportW - w))
        val y = rect.y.coerceIn(0f, max(0f, usableH - h))
        return WindowRect(x, y, w, h)
    }
}
`,
  },
  {
    path: 'core/ui/build.gradle.kts',
    module: ':core:ui',
    language: 'gradle',
    description: 'Modul design system Compose bersama untuk shell desktop NEXORA.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.nexora.ui"
    compileSdk = 35

    defaultConfig {
        minSdk = 29
        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.material3)
}
`,
  },
  {
    path: 'core/ui/src/main/java/com/nexora/ui/theme/NexoraTheme.kt',
    module: ':core:ui',
    language: 'kotlin',
    description: 'Tema Compose Material 3 dengan palet cool slate & cobalt untuk desktop shell.',
    content: `package com.nexora.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val DarkColors = darkColorScheme(
    primary = Color(0xFF3B82F6),
    onPrimary = Color(0xFFFFFFFF),
    background = Color(0xFF0F172A),
    surface = Color(0xFF1E293B),
    onSurface = Color(0xFFF1F5F9),
    outline = Color(0xFF334155)
)

private val LightColors = lightColorScheme(
    primary = Color(0xFF2563EB),
    onPrimary = Color(0xFFFFFFFF),
    background = Color(0xFFF8FAFC),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF0F172A),
    outline = Color(0xFFE2E8F0)
)

@Composable
fun NexoraTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content
    )
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Jetpack Compose desktop shell Stage 3: wallpaper, ikon drag/drop Room, multi-window manager (drag, 8-edge resize, snap, restore, focus, z-order), keyboard, lifecycle, dan Room window_states.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.nexora.data.DesktopIconEntity
import com.nexora.data.DesktopPreferencesModel
import com.nexora.data.WindowStateEntity
import com.nexora.desktop.apps.BuiltInAppRegistry
import com.nexora.desktop.di.NexoraContainer
import com.nexora.system.info.SystemSnapshot
import com.nexora.ui.theme.NexoraTheme
import com.nexora.windowmanager.DesktopWindowState
import com.nexora.windowmanager.SnapZone
import com.nexora.windowmanager.WindowLifecycleController
import com.nexora.windowmanager.WindowLifecycleState
import com.nexora.windowmanager.WindowRect
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import android.os.SystemClock
import com.nexora.system.logging.NexoraLogger
import com.nexora.system.perf.NexoraStartupTracker
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter

@Composable
fun NexoraDesktopShell(
    container: NexoraContainer,
    onFirstFrameReady: () -> Unit = {}
) {
    val scope = rememberCoroutineScope()
    val lifecycleOwner = LocalLifecycleOwner.current
    val focusRequester = remember { FocusRequester() }

    val windowEngine = container.windowManager
    val windows by windowEngine.windows.collectAsState()
    val activeWindowId by windowEngine.activeWindowId.collectAsState()
    val prefs by container.desktopRepository.preferences.collectAsState(
        initial = DesktopPreferencesModel()
    )
    val storedIcons by container.desktopRepository.desktopIcons.collectAsState(
        initial = emptyList()
    )
    val apkHistory by container.desktopRepository.apkInstallHistory.collectAsState(
        initial = emptyList()
    )

    var startMenuOpen by remember { mutableStateOf(false) }
    var calendarOpen by remember { mutableStateOf(false) }
    var notificationsOpen by remember { mutableStateOf(false) }
    var pendingApkUri by remember { mutableStateOf<Pair<Uri, String>?>(null) }
    var snapPreviewZone by remember { mutableStateOf<SnapZone?>(null) }
    var windowsHydrated by remember { mutableStateOf(false) }
    var currentTime by remember { mutableStateOf(LocalTime.now()) }
    var currentDate by remember { mutableStateOf(LocalDate.now()) }

    val timeFormatter = remember { DateTimeFormatter.ofPattern("HH:mm") }
    val dateFormatter = remember { DateTimeFormatter.ofPattern("dd/MM/yy") }

    var notifications by remember {
        mutableStateOf(
            listOf(
                DesktopNotificationItem(
                    id = "welcome-stage3",
                    title = "NEXORA Window Manager Stage 3",
                    message = "Multi-window, 8-edge resize, snap kiri/kanan, keyboard, lifecycle, dan Room v2 aktif.",
                    timestampLabel = "Baru saja"
                ),
                DesktopNotificationItem(
                    id = "runtime-policy",
                    title = "Status Runtime Windows",
                    message = "Belum ada runtime Wine Android resmi terpasang. Tidak ada klaim eksekusi EXE.",
                    timestampLabel = "Kebijakan"
                )
            )
        )
    }

    fun toEntities(list: List<DesktopWindowState>): List<WindowStateEntity> {
        val nowMs = System.currentTimeMillis()
        return list.map { w ->
            WindowStateEntity(
                id = w.id,
                appId = w.appId,
                title = w.title,
                x = w.rect.x,
                y = w.rect.y,
                width = w.rect.width,
                height = w.rect.height,
                restoreX = w.restoreRect.x,
                restoreY = w.restoreRect.y,
                restoreWidth = w.restoreRect.width,
                restoreHeight = w.restoreRect.height,
                isMinimized = w.isMinimized,
                snapZone = w.snapZone.name,
                zIndex = w.zIndex,
                lifecycleState = w.lifecycleState.name,
                updatedAtEpochMs = nowMs
            )
        }
    }

    val lifecycleController = remember(windowEngine) {
        WindowLifecycleController(
            engine = windowEngine,
            onPersistRequested = {
                scope.launch {
                    container.desktopRepository.saveWindowStates(toEntities(windowEngine.windows.value))
                }
            }
        )
    }

    // Integrasi Android Lifecycle host ke WindowManagerEngine
    DisposableEffect(lifecycleOwner, lifecycleController) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> lifecycleController.onHostStarted()
                Lifecycle.Event.ON_RESUME -> lifecycleController.onHostResumed()
                Lifecycle.Event.ON_PAUSE -> lifecycleController.onHostPaused()
                Lifecycle.Event.ON_STOP -> lifecycleController.onHostStopped()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(Unit) {
        val coldMs = NexoraStartupTracker.markFirstFrame(SystemClock.elapsedRealtime())
        NexoraLogger.info("Startup", "Frame Compose pertama siap (\${coldMs}ms)")
        onFirstFrameReady()
        focusRequester.requestFocus()
        while (true) {
            currentTime = LocalTime.now()
            currentDate = LocalDate.now()
            delay(15_000L)
        }
    }

    // Sinkronisasi & migrasi non-destruktif shortcut desktop dari BuiltInAppRegistry.desktopShortcuts.
    // Membaca nilai aktual Room & DataStore melalui .first() agar tidak menimpa posisi user saat frame awal.
    var iconsMigrated by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (!iconsMigrated) {
            val existingIcons = container.desktopRepository.desktopIcons.first()
            val storedPrefs = container.desktopRepository.preferences.first()
            val plan = DesktopIconMigration.planMigration(
                existing = existingIcons,
                currentVersion = storedPrefs.desktopShortcutsVersion,
                targetVersion = BuiltInAppRegistry.DESKTOP_SHORTCUTS_VERSION
            )
            if (plan.requiresUpdate) {
                if (plan.idsToRemove.isNotEmpty()) {
                    container.desktopRepository.removeIcons(plan.idsToRemove)
                }
                if (plan.iconsToUpsert.isNotEmpty()) {
                    container.desktopRepository.saveIcons(plan.iconsToUpsert)
                }
                container.desktopRepository.setDesktopShortcutsVersion(
                    BuiltInAppRegistry.DESKTOP_SHORTCUTS_VERSION
                )
            }
            iconsMigrated = true
        }
    }

    val defaultDesktopIcons = remember {
        BuiltInAppRegistry.desktopShortcuts.mapIndexed { index, app ->
            DesktopIconEntity(
                appId = app.id,
                label = app.title,
                gridCol = 0,
                gridRow = index
            )
        }
    }

    val activeIcons = remember(storedIcons, defaultDesktopIcons) {
        val allowedIds = BuiltInAppRegistry.desktopIconIds
        val filtered = storedIcons.filter { it.appId in allowedIds }
        if (filtered.isNotEmpty()) filtered else defaultDesktopIcons
    }

    val activeWallpaper = DesktopWallpaper.fromId(prefs.wallpaperId)
    val isLightWallpaper = !activeWallpaper.preferDark

    fun pushNotification(title: String, message: String) {
        val id = "ntf-\${System.currentTimeMillis()}"
        notifications = listOf(
            DesktopNotificationItem(
                id = id,
                title = title,
                message = message,
                timestampLabel = currentTime.format(timeFormatter)
            )
        ) + notifications.take(19)
    }

    fun closeOverlays() {
        startMenuOpen = false
        calendarOpen = false
        notificationsOpen = false
    }

    val context = androidx.compose.ui.platform.LocalContext.current
    val density = LocalDensity.current
    val layoutDirection = LocalLayoutDirection.current
    val systemInsetsPadding = WindowInsets.systemBars.union(WindowInsets.displayCutout).asPaddingValues()
    val safeStartDp = systemInsetsPadding.calculateStartPadding(layoutDirection)
    val safeEndDp = systemInsetsPadding.calculateEndPadding(layoutDirection)
    val safeTopDp = systemInsetsPadding.calculateTopPadding()
    val safeBottomDp = systemInsetsPadding.calculateBottomPadding()
    val taskbarHeightDp = 52.dp

    NexoraTheme(darkTheme = prefs.darkTheme) {
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .background(if (isLightWallpaper) Color(0xFFF1F5F9) else Color(0xFF050A1F))
        ) {
            val maxWidthDp: Dp = this@BoxWithConstraints.maxWidth
            val maxHeightDp: Dp = this@BoxWithConstraints.maxHeight
            val usableWidthDp = (maxWidthDp - safeStartDp - safeEndDp).coerceAtLeast(0.dp)
            val usableHeightDp = (maxHeightDp - safeTopDp - safeBottomDp - taskbarHeightDp).coerceAtLeast(0.dp)
            val desktopViewportW = with(density) { usableWidthDp.toPx() }
            val desktopViewportH = with(density) { (usableHeightDp + taskbarHeightDp).toPx() }
            val isPortrait = maxWidthDp < maxHeightDp
            val taskbarHeightPx = with(density) { taskbarHeightDp.toPx() }
            val minWinWidthPx = with(density) { minOf(300.dp, usableWidthDp).toPx() }
            val minWinHeightPx = with(density) { minOf(220.dp, usableHeightDp).toPx() }

            SideEffect {
                windowEngine.updateViewportMetrics(
                    taskbarHeightPx = taskbarHeightPx,
                    minWidthPx = minWinWidthPx,
                    minHeightPx = minWinHeightPx,
                    compactPortrait = isPortrait
                )
            }

            // Hydrate state multi-window dari Room pada start awal
            LaunchedEffect(Unit) {
                if (!windowsHydrated) {
                    windowEngine.updateViewportMetrics(
                        taskbarHeightPx = taskbarHeightPx,
                        minWidthPx = minWinWidthPx,
                        minHeightPx = minWinHeightPx,
                        compactPortrait = isPortrait
                    )
                    val saved = container.desktopRepository.windowStates.first()
                    if (saved.isNotEmpty()) {
                        val restored = saved.map { e ->
                            val snap = runCatching { SnapZone.valueOf(e.snapZone) }
                                .getOrDefault(SnapZone.NONE)
                            val lc = runCatching { WindowLifecycleState.valueOf(e.lifecycleState) }
                                .getOrDefault(WindowLifecycleState.PAUSED)
                            DesktopWindowState(
                                id = e.id,
                                appId = e.appId,
                                title = e.title,
                                rect = WindowRect(e.x, e.y, e.width, e.height),
                                restoreRect = WindowRect(e.restoreX, e.restoreY, e.restoreWidth, e.restoreHeight),
                                isMinimized = e.isMinimized,
                                snapZone = snap,
                                zIndex = e.zIndex,
                                lifecycleState = lc
                            )
                        }
                        windowEngine.restoreState(restored, desktopViewportW, desktopViewportH)
                    }
                    windowsHydrated = true
                }
            }

            // Reflow saat rotasi / ukuran jendela host berubah
            LaunchedEffect(desktopViewportW, desktopViewportH, isPortrait) {
                windowEngine.updateViewportMetrics(
                    taskbarHeightPx = taskbarHeightPx,
                    minWidthPx = minWinWidthPx,
                    minHeightPx = minWinHeightPx,
                    compactPortrait = isPortrait
                )
                windowEngine.onViewportChanged(desktopViewportW, desktopViewportH)
            }

            // Auto-persist perubahan state jendela (debounced 250ms)
            LaunchedEffect(windows, windowsHydrated) {
                if (windowsHydrated) {
                    delay(250L)
                    container.desktopRepository.saveWindowStates(toEntities(windows))
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .focusRequester(focusRequester)
                    .focusable()
                    .onPreviewKeyEvent { keyEvent ->
                        handleDesktopKeyEvent(
                            event = keyEvent,
                            engine = windowEngine,
                            viewportW = desktopViewportW,
                            viewportH = desktopViewportH,
                            onCloseOverlays = { closeOverlays() },
                            onToggleStartMenu = {
                                val next = !startMenuOpen
                                closeOverlays()
                                startMenuOpen = next
                            }
                        )
                    }
            ) {
            // Layer 1: Wallpaper edge-to-edge memenuhi seluruh layar fisik (termasuk cutout & bar sistem)
            DesktopWallpaperLayer(wallpaper = activeWallpaper)

            // Kontainer area desktop aman dari cutout/status bar/nav bar
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(start = safeStartDp, top = safeTopDp, end = safeEndDp, bottom = safeBottomDp)
            ) {
            // Layer 2: Tap backdrop untuk menutup popover
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) { closeOverlays() }
            )

            // Layer 3: Desktop Shortcuts Drag & Drop (persisten via Room, density-aware)
            DesktopShortcutsGrid(
                icons = activeIcons,
                isLightWallpaper = isLightWallpaper,
                viewportWidthPx = desktopViewportW,
                viewportHeightPx = desktopViewportH,
                taskbarReserveDp = taskbarHeightDp,
                onLaunchApp = { appId, label ->
                    closeOverlays()
                    val launchManager = com.nexora.system.launcher.ApplicationLaunchManager(
                        context = context,
                        onOpenInternalRoute = { internalId ->
                            windowEngine.openOrFocus("win-$internalId", internalId, label, desktopViewportW, desktopViewportH)
                        },
                        onNotifyUser = { title, message -> pushNotification(title, message) },
                    )
                    launchManager.launch(appId)
                },
                onMoveIcon = { appId, newCol, newRow ->
                    val updated = activeIcons.map { item ->
                        if (item.appId == appId) item.copy(gridCol = newCol, gridRow = newRow)
                        else item
                    }
                    scope.launch {
                        container.desktopRepository.saveIcons(updated)
                    }
                }
            )

            // Layer 4: Snap Preview Guide Overlay
            WindowSnapPreviewOverlay(
                snapZone = snapPreviewZone,
                maxWidth = usableWidthDp,
                usableHeight = usableHeightDp
            )

            // Layer 5: Multi-Window Internal Layer (diurutkan berdasarkan zIndex)
            windows.filterNot { it.isMinimized }.sortedBy { it.zIndex }.forEach { win ->
                key(win.id) {
                    DesktopWindowFrame(
                        window = win,
                        isActive = win.id == activeWindowId,
                        isPortrait = isPortrait,
                        maxWidth = usableWidthDp,
                        usableHeight = usableHeightDp,
                        viewportWidthPx = desktopViewportW,
                        viewportHeightPx = desktopViewportH,
                        onFocus = { windowEngine.focus(win.id) },
                        onMoveBy = { dx, dy ->
                            windowEngine.moveBy(win.id, dx, dy, desktopViewportW, desktopViewportH)
                        },
                        onResizeFromEdge = { edge, dx, dy ->
                            windowEngine.resizeFromEdge(win.id, edge, dx, dy, desktopViewportW, desktopViewportH)
                        },
                        onSnapPreview = { zone -> snapPreviewZone = zone },
                        onSnap = { zone -> windowEngine.snap(win.id, zone, desktopViewportW, desktopViewportH) },
                        onRestore = { windowEngine.restore(win.id, desktopViewportW, desktopViewportH) },
                        onMinimize = { windowEngine.minimize(win.id) },
                        onToggleMaximize = { windowEngine.toggleMaximize(win.id, desktopViewportW, desktopViewportH) },
                        onClose = {
                            windowEngine.close(win.id)
                            scope.launch { container.desktopRepository.deleteWindowState(win.id) }
                        },
                        detectSnapPreviewZone = { px, py ->
                            windowEngine.detectSnapPreviewZone(px, py, desktopViewportW)
                        }
                    ) {
                        when (win.appId) {
                            "thispc" -> {
                                var snapshot by remember { mutableStateOf<SystemSnapshot?>(null) }
                                LaunchedEffect(Unit) {
                                    snapshot = withContext(Dispatchers.IO) {
                                        container.systemInfoProvider.snapshot()
                                    }
                                }
                                Column(
                                    modifier = Modifier.verticalScroll(rememberScrollState()),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Text("This PC", style = MaterialTheme.typography.titleMedium)
                                    val info = snapshot
                                    if (info == null) {
                                        Text("Memuat informasi perangkat...", style = MaterialTheme.typography.bodySmall)
                                    } else {
                                        Text(
                                            "Perangkat: \${info.manufacturer} \${info.model}",
                                            style = MaterialTheme.typography.bodyMedium
                                        )
                                        Text(
                                            "Android \${info.androidVersion} (API \${info.sdkInt}) · \${info.primaryAbi}",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Text(
                                            "Penyimpanan: \${info.availableStorageMb} MB bebas / \${info.totalStorageMb} MB total",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Text(
                                            "RAM: \${info.availableRamMb} MB bebas / \${info.totalRamMb} MB total",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                    }
                                    Row(
                                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        FilledTonalButton(onClick = {
                                            windowEngine.openOrFocus("win-files", "files", "File Manager", desktopViewportW, desktopViewportH)
                                        }) { Text("Buka File Manager") }
                                        OutlinedButton(onClick = {
                                            windowEngine.openOrFocus("win-settings", "settings", "Settings", desktopViewportW, desktopViewportH)
                                        }) { Text("Settings & Advanced") }
                                    }
                                }
                            }
                            "uninstaller" -> {
                                var userApps by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
                                LaunchedEffect(Unit) {
                                    userApps = withContext(Dispatchers.IO) {
                                        val pm = context.packageManager
                                        runCatching {
                                            pm.getInstalledApplications(0)
                                                .filter { (it.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) == 0 && it.packageName != context.packageName }
                                                .map { pm.getApplicationLabel(it).toString() to it.packageName }
                                                .sortedBy { it.first.lowercase() }
                                                .take(40)
                                        }.getOrDefault(emptyList())
                                    }
                                }
                                Column(
                                    modifier = Modifier.verticalScroll(rememberScrollState()),
                                    verticalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Text("Uninstaller & App Manager", style = MaterialTheme.typography.titleMedium)
                                    Text(
                                        "Penghapusan aplikasi selalu melewati dialog konfirmasi resmi sistem Android.",
                                        style = MaterialTheme.typography.bodySmall
                                    )
                                    OutlinedButton(onClick = {
                                        runCatching {
                                            context.startActivity(
                                                Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS)
                                                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                            )
                                        }.onFailure {
                                            pushNotification("Uninstaller", "Tidak dapat membuka Pengaturan Aplikasi Android.")
                                        }
                                    }) { Text("Buka Pengaturan Aplikasi Android") }
                                    if (userApps.isEmpty()) {
                                        Text(
                                            "Tidak ada aplikasi pengguna tambahan yang terlihat melalui izin Package Visibility.",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                    } else {
                                        userApps.forEach { (appLabel, pkgName) ->
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(appLabel, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    Text(pkgName, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                                TextButton(onClick = {
                                                    val delIntent = Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkgName"))
                                                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                                    runCatching { context.startActivity(delIntent) }.onFailure {
                                                        pushNotification("Uninstaller", "Gagal meminta hapus paket $pkgName.")
                                                    }
                                                }) { Text("Uninstall") }
                                            }
                                        }
                                    }
                                }
                            }
                            "recycle" -> Column(
                                modifier = Modifier.verticalScroll(rememberScrollState()),
                                verticalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                Text("Recycle Bin", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "Recycle Bin kosong. Penghapusan file perangkat selalu dilakukan aman melalui konfirmasi Storage Access Framework (SAF).",
                                    style = MaterialTheme.typography.bodySmall
                                )
                                FilledTonalButton(onClick = {
                                    windowEngine.openOrFocus("win-files", "files", "File Manager", desktopViewportW, desktopViewportH)
                                }) { Text("Buka File Manager") }
                            }
                            "files" -> SafFileExplorerPane(
                                safFileManager = container.safFileManager,
                                onInspectApk = { uri, name ->
                                    pendingApkUri = uri to name
                                    windowEngine.openOrFocus("win-apk", "apk", "APK Manager", desktopViewportW, desktopViewportH)
                                }
                            )
                            "apk" -> ApkManagerPane(
                                apkManager = container.apkInstallerManager,
                                apkInspector = container.apkInspector,
                                history = apkHistory,
                                pendingApkUri = pendingApkUri,
                                onClearPendingApk = { pendingApkUri = null },
                                onRecordHistory = { entry ->
                                    scope.launch { container.desktopRepository.recordApkInstall(entry) }
                                }
                            )
                            "gpu" -> GpuManagerPane(
                                gpuDetector = container.gpuDetector,
                                selectedPreferenceKey = prefs.graphicsPreference,
                                onPreferenceChanged = { mode ->
                                    scope.launch {
                                        container.desktopRepository.setGraphicsPreference(mode)
                                    }
                                    pushNotification("Preferensi GPU Diubah", "Mode grafis aktif: $mode")
                                }
                            )
                            "sysinfo" -> SystemInfoPane(
                                systemInfoProvider = container.systemInfoProvider,
                                gpuDetector = container.gpuDetector,
                                graphicsPreferenceKey = prefs.graphicsPreference
                            )
                            "runtime" -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(
                                    "Backend aktif: \${container.wineBackend.status().state.name}",
                                    style = MaterialTheme.typography.labelSmall
                                )
                                RuntimeManagerPane(
                                    wineBackend = container.wineBackend,
                                    box64Validator = container.box64Validator,
                                    prefixManager = container.prefixManager
                                )
                            }
                            "roadmap" -> Column(
                                modifier = Modifier.verticalScroll(rememberScrollState()),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Text("Build & CI (Advanced Tool)", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "Target build: arm64-v8a / armeabi-v7a · minSdk 29 (Android 10+) · Database: \${container.database.openHelper.databaseName ?: "nexora.db"}",
                                    style = MaterialTheme.typography.bodySmall
                                )
                                Text(
                                    "Shortcut desktop versi \${BuiltInAppRegistry.DESKTOP_SHORTCUTS_VERSION}: \${BuiltInAppRegistry.desktopShortcuts.joinToString { it.title }}",
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                            "settings" -> Column(
                                modifier = Modifier.verticalScroll(rememberScrollState()),
                                verticalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Text("Pengaturan Tema & Wallpaper", style = MaterialTheme.typography.titleSmall)
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    DesktopWallpaper.entries.forEach { wp ->
                                        FilterChip(
                                            selected = activeWallpaper == wp,
                                            onClick = {
                                                scope.launch {
                                                    container.desktopRepository.setWallpaper(wp.id)
                                                    container.desktopRepository.setDarkTheme(wp.preferDark)
                                                }
                                                pushNotification("Wallpaper Diganti", "Wallpaper aktif: \${wp.displayName}")
                                            },
                                            label = { Text(wp.displayName) }
                                        )
                                    }
                                }
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    FilledTonalButton(onClick = {
                                        val next = !prefs.darkTheme
                                        scope.launch { container.desktopRepository.setDarkTheme(next) }
                                        pushNotification("Tema Diubah", if (next) "Mode Gelap aktif" else "Mode Terang aktif")
                                    }) {
                                        Text(if (prefs.darkTheme) "Ganti ke Terang" else "Ganti ke Gelap")
                                    }
                                    FilledTonalButton(onClick = {
                                        val next = !prefs.taskbarCentered
                                        scope.launch { container.desktopRepository.setTaskbarCentered(next) }
                                    }) {
                                        Text(if (prefs.taskbarCentered) "Taskbar: Tengah" else "Taskbar: Kiri")
                                    }
                                }
                                HorizontalDivider()
                                Text("Advanced Tools (Developer)", style = MaterialTheme.typography.titleSmall)
                                Text(
                                    "Alat teknis dipisahkan dari desktop utama dan tetap tersedia di sini.",
                                    style = MaterialTheme.typography.bodySmall
                                )
                                Row(
                                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    OutlinedButton(onClick = {
                                        windowEngine.openOrFocus("win-runtime", "runtime", "Runtime Manager", desktopViewportW, desktopViewportH)
                                    }) { Text("Runtime Manager") }
                                    OutlinedButton(onClick = {
                                        windowEngine.openOrFocus("win-apk", "apk", "APK Manager", desktopViewportW, desktopViewportH)
                                    }) { Text("APK Manager") }
                                    OutlinedButton(onClick = {
                                        windowEngine.openOrFocus("win-gpu", "gpu", "GPU Inspector", desktopViewportW, desktopViewportH)
                                    }) { Text("GPU Inspector") }
                                    OutlinedButton(onClick = {
                                        windowEngine.openOrFocus("win-sysinfo", "sysinfo", "System Info", desktopViewportW, desktopViewportH)
                                    }) { Text("System Info") }
                                    OutlinedButton(onClick = {
                                        windowEngine.openOrFocus("win-roadmap", "roadmap", "Build & CI", desktopViewportW, desktopViewportH)
                                    }) { Text("Build & CI") }
                                }
                            }
                            else -> Text("Modul \${win.title} aktif (database: \${container.database.openHelper.databaseName ?: "nexora.db"})")
                        }
                    }
                }
            }

            // Layer 6: Start Menu & App Drawer
            if (startMenuOpen) {
                Box(
                    modifier = Modifier
                        .align(if (prefs.taskbarCentered) Alignment.BottomCenter else Alignment.BottomStart)
                        .padding(start = if (prefs.taskbarCentered) 0.dp else 12.dp, bottom = taskbarHeightDp + 8.dp)
                ) {
                    StartMenuAndAppDrawer(
                        darkTheme = prefs.darkTheme,
                        isPortrait = isPortrait,
                        maxAvailableWidth = (usableWidthDp - 24.dp).coerceAtLeast(220.dp),
                        maxAvailableHeight = (usableHeightDp - 16.dp).coerceAtLeast(180.dp),
                        onLaunchApp = { appId, label ->
                            startMenuOpen = false
                            val launchManager = com.nexora.system.launcher.ApplicationLaunchManager(
                                context = context,
                                onOpenInternalRoute = { internalId ->
                                    windowEngine.openOrFocus("win-$internalId", internalId, label, desktopViewportW, desktopViewportH)
                                },
                                onNotifyUser = { title, message -> pushNotification(title, message) },
                            )
                            launchManager.launch(appId)
                        },
                        onToggleTheme = {
                            val next = !prefs.darkTheme
                            scope.launch { container.desktopRepository.setDarkTheme(next) }
                            pushNotification("Tema Diubah", if (next) "Mode Gelap aktif" else "Mode Terang aktif")
                        },
                        onDismiss = { startMenuOpen = false }
                    )
                }
            }

            // Layer 7: Clock & Calendar Popover
            if (calendarOpen) {
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 12.dp, bottom = taskbarHeightDp + 8.dp)
                ) {
                    ClockCalendarPopover(
                        maxAvailableWidth = (usableWidthDp - 24.dp).coerceAtLeast(220.dp),
                        maxAvailableHeight = (usableHeightDp - 16.dp).coerceAtLeast(180.dp)
                    )
                }
            }

            // Layer 8: Notification Center & Quick Settings
            if (notificationsOpen) {
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(end = 12.dp, bottom = taskbarHeightDp + 8.dp)
                ) {
                    NotificationCenterPanel(
                        notifications = notifications,
                        darkTheme = prefs.darkTheme,
                        taskbarCentered = prefs.taskbarCentered,
                        maxAvailableWidth = (usableWidthDp - 24.dp).coerceAtLeast(220.dp),
                        maxAvailableHeight = (usableHeightDp - 16.dp).coerceAtLeast(180.dp),
                        onToggleTheme = {
                            val next = !prefs.darkTheme
                            scope.launch { container.desktopRepository.setDarkTheme(next) }
                            pushNotification("Tema Diubah", if (next) "Mode Gelap aktif" else "Mode Terang aktif")
                        },
                        onToggleTaskbarAlignment = {
                            val next = !prefs.taskbarCentered
                            scope.launch { container.desktopRepository.setTaskbarCentered(next) }
                        },
                        onDismissItem = { id ->
                            notifications = notifications.filterNot { it.id == id }
                        },
                        onClearAll = { notifications = emptyList() }
                    )
                }
            }
            }

            // Layer 9: Taskbar Windows-inspired (latar belakang membentang hingga tepi bawah nav bar)
            val taskbarBg = if (prefs.darkTheme) Color(0xEB0F172A) else Color(0xEBFFFFFF)
            val taskbarFg = if (prefs.darkTheme) Color(0xFFF8FAFC) else Color(0xFF0F172A)
            val unreadCount = notifications.count { !it.isRead }

            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.BottomCenter),
                color = taskbarBg,
                tonalElevation = 8.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = safeStartDp, end = safeEndDp, bottom = safeBottomDp)
                        .height(taskbarHeightDp)
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        horizontalArrangement = if (prefs.taskbarCentered && !isPortrait) Arrangement.Center else Arrangement.Start,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        FilledTonalButton(
                            onClick = {
                                val next = !startMenuOpen
                                closeOverlays()
                                startMenuOpen = next
                            },
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                        ) {
                            Text("NEXORA", maxLines = 1)
                        }
                        Spacer(Modifier.width(6.dp))
                        windows.take(if (isPortrait) 2 else 5).forEach { win ->
                            val isFocused = win.id == activeWindowId && !win.isMinimized
                            TextButton(
                                onClick = {
                                    closeOverlays()
                                    windowEngine.toggleTaskbarWindow(win.id)
                                }
                            ) {
                                Text(
                                    text = win.title,
                                    color = if (isFocused) MaterialTheme.colorScheme.primary else taskbarFg,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        TextButton(
                            onClick = {
                                val next = !notificationsOpen
                                closeOverlays()
                                notificationsOpen = next
                                if (next) {
                                    notifications = notifications.map { it.copy(isRead = true) }
                                }
                            },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Text(
                                text = if (unreadCount > 0) "Notif ($unreadCount)" else "Notif",
                                color = taskbarFg,
                                style = MaterialTheme.typography.labelSmall,
                                maxLines = 1
                            )
                        }
                        TextButton(
                            onClick = {
                                val next = !calendarOpen
                                closeOverlays()
                                calendarOpen = next
                            },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    text = currentTime.format(timeFormatter),
                                    color = taskbarFg,
                                    style = MaterialTheme.typography.labelSmall,
                                    maxLines = 1
                                )
                                if (!isPortrait) {
                                    Text(
                                        text = currentDate.format(dateFormatter),
                                        color = taskbarFg.copy(alpha = 0.7f),
                                        style = MaterialTheme.typography.labelSmall,
                                        maxLines = 1
                                    )
                                }
                            }
                        }
                    }
                }
            }
            }
        }
    }
}
`,
  },
];
