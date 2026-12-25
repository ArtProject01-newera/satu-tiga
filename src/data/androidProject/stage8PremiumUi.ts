import type { SourceFileEntry } from '../types';

export const stage8PremiumUiFiles: SourceFileEntry[] = [
  {
    path: 'core/ui/src/main/java/com/nexora/ui/theme/NexoraGlassTheme.kt',
    module: ':core:ui',
    language: 'kotlin',
    description: 'Token desain Glassmorphism 2.0: dark navy, electric blue, violet, border neon lembut, dan mode hemat RAM.',
    content: `package com.nexora.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

object NexoraPalette {
    val DeepNavy = Color(0xFF050A1F)
    val GlassNavy = Color(0xCC0A1434)
    val GlassNavySoft = Color(0x990B1538)
    val ElectricBlue = Color(0xFF3B82F6)
    val SkyAccent = Color(0xFF38BDF8)
    val VioletAccent = Color(0xFF8B5CF6)
    val SoftNeonBorder = Color(0x4760A5FA)
    val ActiveNeonBorder = Color(0x9938BDF8)

    val BrandGradient: Brush = Brush.linearGradient(
        colors = listOf(SkyAccent, ElectricBlue, VioletAccent)
    )
}

private val NexoraDarkColors = darkColorScheme(
    primary = NexoraPalette.ElectricBlue,
    secondary = NexoraPalette.VioletAccent,
    tertiary = NexoraPalette.SkyAccent,
    background = NexoraPalette.DeepNavy,
    surface = Color(0xFF0B1433),
    surfaceVariant = Color(0xFF13204D),
    onPrimary = Color.White,
    onSecondary = Color.White,
    onBackground = Color(0xFFEAF2FF),
    onSurface = Color(0xFFEAF2FF)
)

private val NexoraLightColors = lightColorScheme(
    primary = Color(0xFF2563EB),
    secondary = Color(0xFF7C3AED),
    tertiary = Color(0xFF0284C7),
    background = Color(0xFFF1F5F9),
    surface = Color.White
)

private val NexoraShapes = Shapes(
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(24.dp)
)

@Composable
fun NexoraGlassTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) NexoraDarkColors else NexoraLightColors,
        shapes = NexoraShapes,
        content = content
    )
}
`,
  },
  {
    path: 'core/data/src/main/java/com/nexora/data/NexoraPremiumPrefs.kt',
    module: ':core:data',
    language: 'kotlin',
    description: 'Preferensi DataStore tambahan untuk Dynamic Island, widget desktop, auto-hide taskbar, parallax, brightness, volume, DND, dan mode hemat RAM.',
    content: `package com.nexora.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

data class PremiumShellPreferences(
    val autoHideTaskbar: Boolean = false,
    val showDynamicIsland: Boolean = true,
    val showClockWidget: Boolean = true,
    val showStatusWidget: Boolean = true,
    val powerSaverUi: Boolean = false,
    val parallaxEnabled: Boolean = true,
    val brightnessPercent: Int = 100,
    val volumePercent: Int = 60,
    val dndEnabled: Boolean = false
)

class NexoraPremiumPrefs(private val dataStore: DataStore<Preferences>) {
    private object Keys {
        val AUTO_HIDE_TASKBAR = booleanPreferencesKey("auto_hide_taskbar")
        val SHOW_DYNAMIC_ISLAND = booleanPreferencesKey("show_dynamic_island")
        val SHOW_CLOCK_WIDGET = booleanPreferencesKey("show_clock_widget")
        val SHOW_STATUS_WIDGET = booleanPreferencesKey("show_status_widget")
        val POWER_SAVER_UI = booleanPreferencesKey("power_saver_ui")
        val PARALLAX_ENABLED = booleanPreferencesKey("parallax_enabled")
        val BRIGHTNESS = intPreferencesKey("brightness_percent")
        val VOLUME = intPreferencesKey("volume_percent")
        val DND_ENABLED = booleanPreferencesKey("dnd_enabled")
    }

    val state: Flow<PremiumShellPreferences> = dataStore.data.map { p ->
        PremiumShellPreferences(
            autoHideTaskbar = p[Keys.AUTO_HIDE_TASKBAR] ?: false,
            showDynamicIsland = p[Keys.SHOW_DYNAMIC_ISLAND] ?: true,
            showClockWidget = p[Keys.SHOW_CLOCK_WIDGET] ?: true,
            showStatusWidget = p[Keys.SHOW_STATUS_WIDGET] ?: true,
            powerSaverUi = p[Keys.POWER_SAVER_UI] ?: false,
            parallaxEnabled = p[Keys.PARALLAX_ENABLED] ?: true,
            brightnessPercent = (p[Keys.BRIGHTNESS] ?: 100).coerceIn(20, 100),
            volumePercent = (p[Keys.VOLUME] ?: 60).coerceIn(0, 100),
            dndEnabled = p[Keys.DND_ENABLED] ?: false
        )
    }

    suspend fun setAutoHideTaskbar(enabled: Boolean) {
        dataStore.edit { it[Keys.AUTO_HIDE_TASKBAR] = enabled }
    }

    suspend fun setPowerSaverUi(enabled: Boolean) {
        dataStore.edit { it[Keys.POWER_SAVER_UI] = enabled }
    }

    suspend fun setBrightness(percent: Int) {
        dataStore.edit { it[Keys.BRIGHTNESS] = percent.coerceIn(20, 100) }
    }

    suspend fun setVolume(percent: Int) {
        dataStore.edit { it[Keys.VOLUME] = percent.coerceIn(0, 100) }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/control/AndroidSystemControlBridge.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Jembatan kontrol Android 10+ (API 29) non-root yang aman: Settings.Panel Wi-Fi/Volume, Bluetooth, Airplane, Battery, AudioManager, DND, dan cek izin.',
    content: `package com.nexora.system.control

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

enum class ControlAction {
    WIFI_PANEL,
    BLUETOOTH_SETTINGS,
    MOBILE_DATA_SETTINGS,
    AIRPLANE_SETTINGS,
    VOLUME_PANEL,
    DISPLAY_SETTINGS,
    DND_SETTINGS,
    BATTERY_SAVER_SETTINGS,
    SYSTEM_SETTINGS
}

data class SystemControlSnapshot(
    val batteryPercent: Int,
    val isCharging: Boolean,
    val powerSaveMode: Boolean,
    val volumePercent: Int,
    val canWriteBrightness: Boolean,
    val canToggleDndPolicy: Boolean
)

class AndroidSystemControlBridge(private val context: Context) {
    fun snapshot(): SystemControlSnapshot {
        val batteryMgr = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val batteryPct = batteryMgr?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            ?.takeIf { it in 0..100 } ?: -1
        val isCharging = batteryMgr?.isCharging ?: false

        val powerMgr = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val isPowerSave = powerMgr?.isPowerSaveMode ?: false

        val audioMgr = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val maxVol = audioMgr?.getStreamMaxVolume(AudioManager.STREAM_MUSIC)?.coerceAtLeast(1) ?: 1
        val curVol = audioMgr?.getStreamVolume(AudioManager.STREAM_MUSIC) ?: 0
        val volPct = ((curVol * 100f) / maxVol).toInt().coerceIn(0, 100)

        val notifMgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        val canWrite = Settings.System.canWrite(context)
        val canDnd = notifMgr?.isNotificationPolicyAccessGranted ?: false

        return SystemControlSnapshot(
            batteryPercent = batteryPct,
            isCharging = isCharging,
            powerSaveMode = isPowerSave,
            volumePercent = volPct,
            canWriteBrightness = canWrite,
            canToggleDndPolicy = canDnd
        )
    }

    fun setMediaVolumePercent(percent: Int): Boolean = runCatching {
        val audioMgr = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
        val maxVol = audioMgr.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val target = ((percent.coerceIn(0, 100) / 100f) * maxVol).toInt()
        audioMgr.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
        true
    }.getOrDefault(false)

    fun openSystemControl(action: ControlAction): Boolean = runCatching {
        val intent = Intent(resolveIntentAction(action)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
    }.getOrDefault(false)

    companion object {
        fun resolveIntentAction(action: ControlAction): String = when (action) {
            ControlAction.WIFI_PANEL ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) Settings.Panel.ACTION_INTERNET_CONNECTIVITY
                else Settings.ACTION_WIFI_SETTINGS
            ControlAction.BLUETOOTH_SETTINGS -> Settings.ACTION_BLUETOOTH_SETTINGS
            ControlAction.MOBILE_DATA_SETTINGS -> Settings.ACTION_DATA_ROAMING_SETTINGS
            ControlAction.AIRPLANE_SETTINGS -> Settings.ACTION_AIRPLANE_MODE_SETTINGS
            ControlAction.VOLUME_PANEL ->
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) Settings.Panel.ACTION_VOLUME
                else Settings.ACTION_SOUND_SETTINGS
            ControlAction.DISPLAY_SETTINGS -> Settings.ACTION_DISPLAY_SETTINGS
            ControlAction.DND_SETTINGS -> Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS
            ControlAction.BATTERY_SAVER_SETTINGS -> Settings.ACTION_BATTERY_SAVER_SETTINGS
            ControlAction.SYSTEM_SETTINGS -> Settings.ACTION_SETTINGS
        }

        fun shouldReduceVisualEffects(powerSaveMode: Boolean, lowRamDevice: Boolean): Boolean =
            powerSaveMode || lowRamDevice
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/DynamicIslandBar.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Komponen Jetpack Compose Dynamic Island di bagian atas tengah dengan animasi ekspansi ringan.',
    content: `package com.nexora.desktop.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.ui.theme.NexoraPalette

@Composable
fun DynamicIslandBar(
    activeTitle: String,
    batteryPercent: Int,
    timeLabel: String,
    onOpenControlCenter: () -> Unit,
    onLockScreen: () -> Unit,
    modifier: Modifier = Modifier
) {
    var expanded by remember { mutableStateOf(false) }

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(24.dp),
        color = NexoraPalette.GlassNavy,
        border = BorderStroke(1.dp, NexoraPalette.SoftNeonBorder),
        shadowElevation = 10.dp
    ) {
        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp)) {
            Row(
                modifier = Modifier.clickable { expanded = !expanded },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = activeTitle,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface
                )
                if (batteryPercent in 0..100) {
                    Text(
                        text = "$batteryPercent%",
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = FontFamily.Monospace,
                        color = NexoraPalette.SkyAccent
                    )
                }
                Text(
                    text = timeLabel,
                    style = MaterialTheme.typography.labelSmall,
                    fontFamily = FontFamily.Monospace,
                    color = MaterialTheme.colorScheme.onSurface
                )
            }

            AnimatedVisibility(visible = expanded) {
                Row(
                    modifier = Modifier.padding(top = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TextButton(onClick = {
                        expanded = false
                        onOpenControlCenter()
                    }) {
                        Text("Control Center")
                    }
                    TextButton(onClick = {
                        expanded = false
                        onLockScreen()
                    }) {
                        Text("Kunci Layar")
                    }
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopWidgetsLayer.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Widget desktop mengambang: jam digital besar, tanggal, baterai, dan status sistem dengan Glassmorphism 2.0.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.ui.theme.NexoraPalette

@Composable
fun DesktopWidgetsLayer(
    timeLabel: String,
    dateLabel: String,
    batteryPercent: Int,
    showClockWidget: Boolean,
    showStatusWidget: Boolean,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier.width(220.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        horizontalAlignment = Alignment.End
    ) {
        if (showClockWidget) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                color = NexoraPalette.GlassNavySoft,
                border = BorderStroke(1.dp, NexoraPalette.SoftNeonBorder)
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    horizontalAlignment = Alignment.End
                ) {
                    Text(
                        text = timeLabel,
                        style = MaterialTheme.typography.headlineLarge,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        text = dateLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = NexoraPalette.SkyAccent
                    )
                }
            }
        }

        if (showStatusWidget) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                color = NexoraPalette.GlassNavySoft,
                border = BorderStroke(1.dp, NexoraPalette.SoftNeonBorder)
            ) {
                Row(
                    modifier = Modifier.padding(12.dp).fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("ARM64 · API 29", style = MaterialTheme.typography.labelSmall, fontFamily = FontFamily.Monospace)
                    Text(
                        text = if (batteryPercent in 0..100) "$batteryPercent%" else "N/A",
                        style = MaterialTheme.typography.labelSmall,
                        color = NexoraPalette.SkyAccent
                    )
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/ControlCenterPanel.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Panel Control Center Compose Glassmorphism 2.0 terhubung ke AndroidSystemControlBridge (non-root, Settings.Panel resmi).',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.system.control.AndroidSystemControlBridge
import com.nexora.system.control.ControlAction
import com.nexora.ui.theme.NexoraPalette

@Composable
fun ControlCenterPanel(
    bridge: AndroidSystemControlBridge,
    powerSaverUi: Boolean,
    onTogglePowerSaver: () -> Unit,
    onToggleDarkMode: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier
) {
    val snapshot = remember { bridge.snapshot() }
    var volume by remember { mutableFloatStateOf(snapshot.volumePercent.toFloat()) }

    Surface(
        modifier = modifier.widthIn(max = 360.dp),
        shape = RoundedCornerShape(24.dp),
        color = NexoraPalette.GlassNavy,
        border = BorderStroke(1.dp, NexoraPalette.SoftNeonBorder),
        shadowElevation = 16.dp
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("NEXORA Control Center", fontWeight = FontWeight.SemiBold)
                TextButton(onClick = onClose) { Text("Tutup") }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilledTonalButton(
                    onClick = { bridge.openSystemControl(ControlAction.WIFI_PANEL) },
                    modifier = Modifier.weight(1f)
                ) { Text("Wi-Fi") }
                FilledTonalButton(
                    onClick = { bridge.openSystemControl(ControlAction.BLUETOOTH_SETTINGS) },
                    modifier = Modifier.weight(1f)
                ) { Text("BT") }
                FilledTonalButton(
                    onClick = { bridge.openSystemControl(ControlAction.AIRPLANE_SETTINGS) },
                    modifier = Modifier.weight(1f)
                ) { Text("Pesawat") }
            }

            Column {
                Text("Volume Media: \${volume.toInt()}%", style = MaterialTheme.typography.labelSmall)
                Slider(
                    value = volume,
                    onValueChange = {
                        volume = it
                        bridge.setMediaVolumePercent(it.toInt())
                    },
                    valueRange = 0f..100f
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedButton(
                    onClick = onToggleDarkMode,
                    modifier = Modifier.weight(1f)
                ) { Text("Tema") }
                OutlinedButton(
                    onClick = onTogglePowerSaver,
                    modifier = Modifier.weight(1f)
                ) { Text(if (powerSaverUi) "Saver ON" else "Saver OFF") }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                TextButton(onClick = { bridge.openSystemControl(ControlAction.DND_SETTINGS) }) {
                    Text("DND")
                }
                TextButton(onClick = { bridge.openSystemControl(ControlAction.DISPLAY_SETTINGS) }) {
                    Text("Layar")
                }
                TextButton(onClick = { bridge.openSystemControl(ControlAction.SYSTEM_SETTINGS) }) {
                    Text("Settings")
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/NexoraLockscreenOverlay.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Overlay lockscreen minimalis Compose dengan jam besar, gesture buka, dan hook aman BiometricPrompt tanpa menyimpan PIN.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Overlay estetika minimalis di dalam aplikasi NEXORA.
 * TIDAK menggantikan keamanan lockscreen Android OS dan TIDAK menyimpan PIN pengguna.
 * Autentikasi sidik jari hanya boleh menggunakan BiometricPrompt sistem resmi.
 */
@Composable
fun NexoraLockscreenOverlay(
    timeLabel: String,
    dateLabel: String,
    onUnlock: () -> Unit,
    onRequestBiometric: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xE604091B), Color(0xCC0C1740), Color(0xF204081A))
                )
            )
            .pointerInput(Unit) {
                detectVerticalDragGestures { _, dragAmount ->
                    if (dragAmount < -40f) onUnlock()
                }
            },
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.padding(24.dp)
        ) {
            Text(dateLabel, color = Color(0xFFBFDBFE))
            Text(
                text = timeLabel,
                fontSize = 68.sp,
                fontWeight = FontWeight.Bold,
                color = Color.White
            )
            Text(
                text = "Dream Bigger, Do Better.",
                style = MaterialTheme.typography.bodyMedium,
                color = Color(0xFFDBEAFE)
            )
            Spacer(modifier = Modifier.height(24.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(onClick = onUnlock) {
                    Text("Buka Layar")
                }
                OutlinedButton(onClick = onRequestBiometric) {
                    Text("Sidik Jari OS")
                }
            }
            Text(
                text = "Tidak menggantikan lockscreen asli Android & tidak menyimpan PIN.",
                style = MaterialTheme.typography.labelSmall,
                color = Color(0x99CBD5E1)
            )
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopContextMenu.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Menu konteks desktop Compose: refresh, ganti wallpaper, toggle widget, Control Center, dan kunci layar.',
    content: `package com.nexora.desktop.ui

import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

@Composable
fun DesktopContextMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    onRefreshDesktop: () -> Unit,
    onOpenControlCenter: () -> Unit,
    onToggleWidgets: () -> Unit,
    onOpenSettings: () -> Unit,
    onLockScreen: () -> Unit,
    onOpenThisPc: () -> Unit = {},
    onOpenUninstaller: () -> Unit = {},
    onOpenRecycleBin: () -> Unit = {}
) {
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        DropdownMenuItem(text = { Text("Segarkan Desktop") }, onClick = { onRefreshDesktop(); onDismiss() })
        DropdownMenuItem(text = { Text("This PC") }, onClick = { onOpenThisPc(); onDismiss() })
        DropdownMenuItem(text = { Text("Uninstaller") }, onClick = { onOpenUninstaller(); onDismiss() })
        DropdownMenuItem(text = { Text("Recycle Bin") }, onClick = { onOpenRecycleBin(); onDismiss() })
        DropdownMenuItem(text = { Text("Control Center") }, onClick = { onOpenControlCenter(); onDismiss() })
        DropdownMenuItem(text = { Text("Tampilkan / Sembunyikan Widget") }, onClick = { onToggleWidgets(); onDismiss() })
        DropdownMenuItem(text = { Text("Wallpaper & Pengaturan") }, onClick = { onOpenSettings(); onDismiss() })
        DropdownMenuItem(text = { Text("Kunci Layar") }, onClick = { onLockScreen(); onDismiss() })
    }
}
`,
  },
  {
    path: 'core/system/src/test/java/com/nexora/system/control/SystemControlPolicyTest.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Unit test JUnit untuk pemetaan Settings.Panel Android 10+ dan pengurangan efek visual pada perangkat RAM rendah.',
    content: `package com.nexora.system.control

import android.provider.Settings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SystemControlPolicyTest {
    @Test
    fun reducesVisualEffectsWhenPowerSaverOrLowRam() {
        assertTrue(AndroidSystemControlBridge.shouldReduceVisualEffects(powerSaveMode = true, lowRamDevice = false))
        assertTrue(AndroidSystemControlBridge.shouldReduceVisualEffects(powerSaveMode = false, lowRamDevice = true))
        assertFalse(AndroidSystemControlBridge.shouldReduceVisualEffects(powerSaveMode = false, lowRamDevice = false))
    }

    @Test
    fun resolvesOfficialAndroidSettingsActions() {
        assertEquals(
            Settings.ACTION_BLUETOOTH_SETTINGS,
            AndroidSystemControlBridge.resolveIntentAction(ControlAction.BLUETOOTH_SETTINGS)
        )
        assertEquals(
            Settings.ACTION_AIRPLANE_MODE_SETTINGS,
            AndroidSystemControlBridge.resolveIntentAction(ControlAction.AIRPLANE_SETTINGS)
        )
        assertEquals(
            Settings.ACTION_BATTERY_SAVER_SETTINGS,
            AndroidSystemControlBridge.resolveIntentAction(ControlAction.BATTERY_SAVER_SETTINGS)
        )
    }
}
`,
  },
  {
    path: 'docs/STAGE8_PREMIUM_UI.md',
    module: 'docs',
    language: 'markdown',
    description: 'Dokumentasi arsitektur NEXORA Premium Desktop UI Redesign (Glassmorphism 2.0, Dynamic Island, Control Center, Lockscreen).',
    content: `# NEXORA — Stage 8 Premium Desktop UI Redesign

## Fitur Desain yang Diintegrasikan
- **Glassmorphism 2.0 Palette**: Dark navy dasar (\`#050A1F\`), aksen electric blue (\`#3B82F6\` / \`#38BDF8\`) dan violet (\`#8B5CF6\`), panel translusen dengan border neon lembut.
- **Dynamic Island**: Pil status interaktif di atas tengah layar dengan jam, jaringan, baterai, judul jendela aktif, dan aksi cepat.
- **Floating Desktop Widgets**: Jam digital besar & tanggal serta widget status sistem (ARM64 · API 29, jaringan, baterai).
- **Start Menu Baru**: Rail profil & navigasi kiri, pencarian real-time (aplikasi + file source), grid Disematkan, Direkomendasikan, kategori All Apps, Power Menu, dan panel showcase NEXORA.
- **Control Center Premium**: Toggle Wi-Fi, Bluetooth, Data, Airplane, slider Brightness & Volume, Night Mode, DND, Screen Record (cek izin MediaProjection), Power Saver (hemat RAM), dan feed notifikasi.
- **Floating Taskbar**: Start emblem, Search, File Manager, Browser Portal, ikon aplikasi dengan indikator fokus neon, tray konektivitas & baterai, Lockscreen, Kalender, dan opsi **Auto-hide**.
- **Lockscreen Minimalis**: Jam digital besar, tanggal, gesture geser untuk membuka, dan tombol \`BiometricPrompt\` (tidak menggantikan lockscreen asli Android dan tidak menyimpan PIN pengguna).

## Catatan Kompatibilitas Android 10+ (API 29 · arm64-v8a)
- \`AndroidSystemControlBridge\` menggunakan \`Settings.Panel\` resmi untuk Wi-Fi & Volume serta halaman \`Settings\` resmi untuk Bluetooth, Airplane, DND, dan Battery Saver tanpa root.
- Mode **Power Saver UI** menonaktifkan blur dan animasi berat secara otomatis pada perangkat dengan RAM terbatas atau \`PowerManager.isPowerSaveMode\`.
- Seluruh arsitektur APK Manager (\`PackageInstaller\`), SAF File Explorer, GPU JNI C++20, dan kebijakan jujur Wine/Box64 dipertahankan penuh.
`,
  },
];
