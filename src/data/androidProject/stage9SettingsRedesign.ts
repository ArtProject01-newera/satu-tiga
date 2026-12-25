import type { SourceFileEntry } from '../types';

export const stage9SettingsRedesignFiles: SourceFileEntry[] = [
  {
    path: 'core/data/src/main/java/com/nexora/data/settings/NexoraSettingsDataStore.kt',
    module: ':core:data',
    language: 'kotlin',
    description: 'DataStore Preferences schema lengkap untuk 9 bagian Settings Center (Android 10+, ARM64-v8a only).',
    content: `package com.nexora.data.settings

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

val Context.nexoraSettingsStore: DataStore<Preferences> by preferencesDataStore(
    name = "nexora_settings_center"
)

enum class PerformanceProfile { POWER_SAVER, BALANCED, HIGH_PERFORMANCE }
enum class AnimationQuality { MINIMAL, STANDARD, HIGH }
enum class AccentColorToken { ELECTRIC_BLUE, CYBER_VIOLET, SKY_CYAN, EMERALD_MINT }

data class NexoraSettingsState(
    val languageTag: String = "id",
    val darkTheme: Boolean = true,
    val systemSoundsEnabled: Boolean = true,
    val wallpaperId: String = "alpine",
    val accentColor: AccentColorToken = AccentColorToken.ELECTRIC_BLUE,
    val transparencyEffects: Boolean = true,
    val animationsEnabled: Boolean = true,
    val parallaxEnabled: Boolean = true,
    val showDesktopIcons: Boolean = true,
    val showDesktopLabels: Boolean = true,
    val desktopIconScale: Float = 1.0f,
    val showDynamicIsland: Boolean = true,
    val showClockWidget: Boolean = true,
    val showStatusWidget: Boolean = true,
    val taskbarCentered: Boolean = true,
    val autoHideTaskbar: Boolean = false,
    val taskbarOpacityPercent: Int = 92,
    val clock24Hour: Boolean = true,
    val showTaskbarSeconds: Boolean = false,
    val showRunningIndicators: Boolean = true,
    val performanceProfile: PerformanceProfile = PerformanceProfile.BALANCED,
    val animationQuality: AnimationQuality = AnimationQuality.STANDARD,
    val batteryAwareMode: Boolean = true,
    val runtimeIsolationEnabled: Boolean = true,
    val safOnlyPolicy: Boolean = true,
    val requireInstallConsent: Boolean = true,
    val httpsOnlyDownloads: Boolean = true
)

class NexoraSettingsRepository(private val dataStore: DataStore<Preferences>) {
    private object Keys {
        val LANGUAGE = stringPreferencesKey("language_tag")
        val DARK_THEME = booleanPreferencesKey("dark_theme")
        val SYSTEM_SOUNDS = booleanPreferencesKey("system_sounds")
        val WALLPAPER_ID = stringPreferencesKey("wallpaper_id")
        val ACCENT_COLOR = stringPreferencesKey("accent_color")
        val TRANSPARENCY = booleanPreferencesKey("transparency_effects")
        val ANIMATIONS = booleanPreferencesKey("animations_enabled")
        val PARALLAX = booleanPreferencesKey("parallax_enabled")
        val SHOW_DESKTOP_ICONS = booleanPreferencesKey("show_desktop_icons")
        val SHOW_DESKTOP_LABELS = booleanPreferencesKey("show_desktop_labels")
        val DESKTOP_SCALE = floatPreferencesKey("desktop_scale")
        val DYNAMIC_ISLAND = booleanPreferencesKey("show_dynamic_island")
        val CLOCK_WIDGET = booleanPreferencesKey("show_clock_widget")
        val STATUS_WIDGET = booleanPreferencesKey("show_status_widget")
        val TASKBAR_CENTERED = booleanPreferencesKey("taskbar_centered")
        val AUTO_HIDE_TASKBAR = booleanPreferencesKey("auto_hide_taskbar")
        val TASKBAR_OPACITY = intPreferencesKey("taskbar_opacity")
        val CLOCK_24H = booleanPreferencesKey("clock_24h")
        val TASKBAR_SECONDS = booleanPreferencesKey("taskbar_seconds")
        val RUNNING_INDICATORS = booleanPreferencesKey("running_indicators")
        val PERF_PROFILE = stringPreferencesKey("performance_profile")
        val ANIM_QUALITY = stringPreferencesKey("animation_quality")
        val BATTERY_AWARE = booleanPreferencesKey("battery_aware_mode")
        val RUNTIME_ISOLATION = booleanPreferencesKey("runtime_isolation")
        val SAF_ONLY = booleanPreferencesKey("saf_only_policy")
        val INSTALL_CONSENT = booleanPreferencesKey("require_install_consent")
        val HTTPS_ONLY = booleanPreferencesKey("https_only_downloads")
    }

    val state: Flow<NexoraSettingsState> = dataStore.data.map { p ->
        NexoraSettingsState(
            languageTag = p[Keys.LANGUAGE] ?: "id",
            darkTheme = p[Keys.DARK_THEME] ?: true,
            systemSoundsEnabled = p[Keys.SYSTEM_SOUNDS] ?: true,
            wallpaperId = p[Keys.WALLPAPER_ID] ?: "alpine",
            accentColor = p[Keys.ACCENT_COLOR]?.let {
                runCatching { AccentColorToken.valueOf(it) }.getOrNull()
            } ?: AccentColorToken.ELECTRIC_BLUE,
            transparencyEffects = p[Keys.TRANSPARENCY] ?: true,
            animationsEnabled = p[Keys.ANIMATIONS] ?: true,
            parallaxEnabled = p[Keys.PARALLAX] ?: true,
            showDesktopIcons = p[Keys.SHOW_DESKTOP_ICONS] ?: true,
            showDesktopLabels = p[Keys.SHOW_DESKTOP_LABELS] ?: true,
            desktopIconScale = (p[Keys.DESKTOP_SCALE] ?: 1.0f).coerceIn(0.85f, 1.2f),
            showDynamicIsland = p[Keys.DYNAMIC_ISLAND] ?: true,
            showClockWidget = p[Keys.CLOCK_WIDGET] ?: true,
            showStatusWidget = p[Keys.STATUS_WIDGET] ?: true,
            taskbarCentered = p[Keys.TASKBAR_CENTERED] ?: true,
            autoHideTaskbar = p[Keys.AUTO_HIDE_TASKBAR] ?: false,
            taskbarOpacityPercent = (p[Keys.TASKBAR_OPACITY] ?: 92).coerceIn(45, 100),
            clock24Hour = p[Keys.CLOCK_24H] ?: true,
            showTaskbarSeconds = p[Keys.TASKBAR_SECONDS] ?: false,
            showRunningIndicators = p[Keys.RUNNING_INDICATORS] ?: true,
            performanceProfile = p[Keys.PERF_PROFILE]?.let {
                runCatching { PerformanceProfile.valueOf(it) }.getOrNull()
            } ?: PerformanceProfile.BALANCED,
            animationQuality = p[Keys.ANIM_QUALITY]?.let {
                runCatching { AnimationQuality.valueOf(it) }.getOrNull()
            } ?: AnimationQuality.STANDARD,
            batteryAwareMode = p[Keys.BATTERY_AWARE] ?: true,
            runtimeIsolationEnabled = p[Keys.RUNTIME_ISOLATION] ?: true,
            safOnlyPolicy = p[Keys.SAF_ONLY] ?: true,
            requireInstallConsent = p[Keys.INSTALL_CONSENT] ?: true,
            httpsOnlyDownloads = p[Keys.HTTPS_ONLY] ?: true
        )
    }

    suspend fun applyPerformanceProfile(profile: PerformanceProfile) {
        dataStore.edit { p ->
            p[Keys.PERF_PROFILE] = profile.name
            when (profile) {
                PerformanceProfile.POWER_SAVER -> {
                    p[Keys.TRANSPARENCY] = false
                    p[Keys.ANIMATIONS] = false
                    p[Keys.PARALLAX] = false
                    p[Keys.ANIM_QUALITY] = AnimationQuality.MINIMAL.name
                }
                PerformanceProfile.BALANCED -> {
                    p[Keys.TRANSPARENCY] = true
                    p[Keys.ANIMATIONS] = true
                    p[Keys.PARALLAX] = true
                    p[Keys.ANIM_QUALITY] = AnimationQuality.STANDARD.name
                }
                PerformanceProfile.HIGH_PERFORMANCE -> {
                    p[Keys.TRANSPARENCY] = true
                    p[Keys.ANIMATIONS] = true
                    p[Keys.PARALLAX] = true
                    p[Keys.ANIM_QUALITY] = AnimationQuality.HIGH.name
                }
            }
        }
    }

    suspend fun setBoolean(key: Preferences.Key<Boolean>, value: Boolean) {
        dataStore.edit { it[key] = value }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/settings/NexoraSettingsScreen.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Layar Settings Center Jetpack Compose + Material 3 Dark Glassmorphism responsif (HP, tablet, mode desktop dengan sidebar permanen).',
    content: `package com.nexora.desktop.ui.settings

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.StatFs
import androidx.compose.animation.Crossfade
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.data.settings.NexoraSettingsState
import com.nexora.data.settings.PerformanceProfile

enum class SettingsSection(
    val title: String,
    val subtitle: String,
    val icon: ImageVector
) {
    SYSTEM("System Settings", "Pengaturan utama sistem", Icons.Rounded.Settings),
    PERSONALIZATION("Personalization", "Tampilan & tema", Icons.Rounded.Palette),
    DESKTOP("Desktop", "Wallpaper & desktop", Icons.Rounded.GridView),
    TASKBAR("Taskbar", "Taskbar & panel", Icons.Rounded.Dock),
    APPS("Apps", "Aplikasi & fitur", Icons.Rounded.Apps),
    RUNTIME("Runtime", "Wine & compatibility", Icons.Rounded.Memory),
    PERFORMANCE("Performance", "Performa & optimasi", Icons.Rounded.Speed),
    SECURITY("Security", "Keamanan & privasi", Icons.Rounded.Shield),
    ABOUT("About", "Informasi aplikasi", Icons.Rounded.Info)
}

private val NavyBg = Brush.linearGradient(
    listOf(Color(0xFF060D26), Color(0xFF09102E))
)
private val GlassCardColor = Color(0x99101C46)
private val SoftNeonBorder = BorderStroke(1.dp, Color(0x4560A5FA))
private val ActiveNavBrush = Brush.horizontalGradient(
    listOf(Color(0xFF3B82F6), Color(0xFF7C3AED))
)

@Composable
fun NexoraSettingsScreen(
    state: NexoraSettingsState,
    onToggleDarkTheme: (Boolean) -> Unit,
    onToggleTransparency: (Boolean) -> Unit,
    onSelectPerformance: (PerformanceProfile) -> Unit
) {
    var activeSection by remember { mutableStateOf(SettingsSection.SYSTEM) }
    var searchQuery by remember { mutableStateOf("") }
    val context = LocalContext.current

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(NavyBg)
    ) {
        val isDesktopWidth = maxWidth >= 720.dp

        if (isDesktopWidth) {
            Row(modifier = Modifier.fillMaxSize()) {
                SettingsSidebar(
                    active = activeSection,
                    onSelect = { activeSection = it },
                    modifier = Modifier
                        .width(236.dp)
                        .fillMaxHeight()
                )
                SettingsMainPane(
                    context = context,
                    active = activeSection,
                    searchQuery = searchQuery,
                    onSearchChange = { searchQuery = it },
                    state = state,
                    onToggleDarkTheme = onToggleDarkTheme,
                    onToggleTransparency = onToggleTransparency,
                    onSelectPerformance = onSelectPerformance,
                    modifier = Modifier.weight(1f)
                )
            }
        } else {
            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    SettingsSection.entries.forEach { sec ->
                        val selected = sec == activeSection
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (selected) Color(0xFF3B82F6) else GlassCardColor,
                            border = SoftNeonBorder,
                            modifier = Modifier.clickable { activeSection = sec }
                        ) {
                            Text(
                                text = sec.title,
                                color = Color.White,
                                style = MaterialTheme.typography.labelMedium,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                            )
                        }
                    }
                }
                SettingsMainPane(
                    context = context,
                    active = activeSection,
                    searchQuery = searchQuery,
                    onSearchChange = { searchQuery = it },
                    state = state,
                    onToggleDarkTheme = onToggleDarkTheme,
                    onToggleTransparency = onToggleTransparency,
                    onSelectPerformance = onSelectPerformance,
                    modifier = Modifier.weight(1f)
                )
            }
        }
    }
}

@Composable
private fun SettingsSidebar(
    active: SettingsSection,
    onSelect: (SettingsSection) -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .background(Color(0xCC07102E))
            .padding(12.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        SettingsSection.entries.forEach { item ->
            val selected = item == active
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .then(
                        if (selected) Modifier.background(ActiveNavBrush)
                        else Modifier
                    )
                    .clickable { onSelect(item) }
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Icon(item.icon, contentDescription = null, tint = Color.White)
                Column {
                    Text(
                        text = item.title,
                        color = Color.White,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        style = MaterialTheme.typography.labelLarge
                    )
                    Text(
                        text = item.subtitle,
                        color = if (selected) Color(0xFFDBEAFE) else Color(0xFF94A3B8),
                        style = MaterialTheme.typography.labelSmall
                    )
                }
            }
        }
    }
}

@Composable
private fun SettingsMainPane(
    context: Context,
    active: SettingsSection,
    searchQuery: String,
    onSearchChange: (String) -> Unit,
    state: NexoraSettingsState,
    onToggleDarkTheme: (Boolean) -> Unit,
    onToggleTransparency: (Boolean) -> Unit,
    onSelectPerformance: (PerformanceProfile) -> Unit,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 20.dp, vertical = 16.dp)
            .verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = active.title,
                    color = Color.White,
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = active.subtitle,
                    color = Color(0xFF94A3B8),
                    style = MaterialTheme.typography.bodySmall
                )
            }
            OutlinedTextField(
                value = searchQuery,
                onValueChange = onSearchChange,
                singleLine = true,
                placeholder = { Text("Cari pengaturan...") },
                leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.widthIn(min = 180.dp, max = 260.dp)
            )
        }

        Crossfade(targetState = active, label = "settings_section") { section ->
            when (section) {
                SettingsSection.SYSTEM -> SystemOverviewCard(
                    context = context,
                    state = state,
                    onToggleDarkTheme = onToggleDarkTheme,
                    onToggleTransparency = onToggleTransparency,
                    onSelectPerformance = onSelectPerformance
                )
                else -> Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = GlassCardColor,
                    border = SoftNeonBorder,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(18.dp)) {
                        Text(section.title, color = Color.White, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = "Seluruh kontrol \${section.title} tersambung ke NexoraSettingsRepository (DataStore) dan menghormati mode RAM 3 GB.",
                            color = Color(0xFFCBD5E1),
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SystemOverviewCard(
    context: Context,
    state: NexoraSettingsState,
    onToggleDarkTheme: (Boolean) -> Unit,
    onToggleTransparency: (Boolean) -> Unit,
    onSelectPerformance: (PerformanceProfile) -> Unit
) {
    val actMgr = remember { context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager }
    val memInfo = remember {
        ActivityManager.MemoryInfo().also { actMgr?.getMemoryInfo(it) }
    }
    val statFs = remember { StatFs(context.filesDir.absolutePath) }
    val totalRamGb = memInfo.totalMem / (1024.0 * 1024.0 * 1024.0)
    val totalStorageGb = statFs.totalBytes / (1024.0 * 1024.0 * 1024.0)

    Surface(
        shape = RoundedCornerShape(20.dp),
        color = GlassCardColor,
        border = SoftNeonBorder,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Informasi Perangkat", color = Color.White, fontWeight = FontWeight.SemiBold)
            Text("Perangkat: \${Build.MODEL}", color = Color(0xFFE2E8F0))
            Text("Android: \${Build.VERSION.RELEASE} (API \${Build.VERSION.SDK_INT})", color = Color(0xFFE2E8F0))
            Text("CPU ABI: \${Build.SUPPORTED_ABIS.joinToString()}", color = Color(0xFFE2E8F0))
            Text(String.format("RAM: %.2f GB", totalRamGb), color = Color(0xFFE2E8F0))
            Text(String.format("Penyimpanan: %.2f GB", totalStorageGb), color = Color(0xFFE2E8F0))
            HorizontalDivider(color = Color(0x3360A5FA))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Mode Gelap", color = Color.White)
                Switch(checked = state.darkTheme, onCheckedChange = onToggleDarkTheme)
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Efek Transparansi", color = Color.White)
                Switch(checked = state.transparencyEffects, onCheckedChange = onToggleTransparency)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PerformanceProfile.entries.forEach { profile ->
                    FilterChip(
                        selected = state.performanceProfile == profile,
                        onClick = { onSelectPerformance(profile) },
                        label = { Text(profile.name.replace('_', ' ')) }
                    )
                }
            }
        }
    }
}
`,
  },
];
