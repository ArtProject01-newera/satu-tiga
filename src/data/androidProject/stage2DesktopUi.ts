import type { SourceFileEntry } from '../types';

export const stage2DesktopUiFiles: SourceFileEntry[] = [
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopModels.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Model shortcut desktop, wallpaper, notifikasi, dan katalog aplikasi Stage 2.',
    content: `package com.nexora.desktop.ui

import com.nexora.data.DesktopIconEntity
import com.nexora.desktop.apps.BuiltInAppRegistry

data class DesktopAppShortcut(
    val appId: String,
    val label: String,
    val category: String,
    val defaultCol: Int,
    val defaultRow: Int
)

data class DesktopNotificationItem(
    val id: String,
    val title: String,
    val message: String,
    val timestampLabel: String,
    val isRead: Boolean = false
)

enum class DesktopWallpaper(val id: String, val displayName: String, val preferDark: Boolean) {
    SLATE_DUSK("dusk", "Slate Dusk", true),
    ALPINE_RIDGE("alpine", "Alpine Ridge", true),
    MIST_DAYLIGHT("daylight", "Mist Daylight", false);

    companion object {
        fun fromId(id: String): DesktopWallpaper =
            entries.find { it.id == id } ?: SLATE_DUSK
    }
}

data class DesktopIconMigrationPlan(
    val idsToRemove: List<String>,
    val iconsToUpsert: List<DesktopIconEntity>,
    val requiresUpdate: Boolean
)

/**
 * Safe, non-destructive desktop shortcut migration planner.
 * Removes legacy developer icons while preserving user-arranged positions of valid icons.
 */
object DesktopIconMigration {
    fun planMigration(
        existing: List<DesktopIconEntity>,
        currentVersion: Int,
        targetVersion: Int = BuiltInAppRegistry.DESKTOP_SHORTCUTS_VERSION
    ): DesktopIconMigrationPlan {
        val canonical = BuiltInAppRegistry.desktopShortcuts
        val canonicalIds = BuiltInAppRegistry.desktopIconIds
        val legacyIds = BuiltInAppRegistry.legacyDeveloperDesktopIds

        val idsToRemove = existing
            .map { it.appId }
            .filter { it in legacyIds && it !in canonicalIds }
            .distinct()

        val preserved = existing
            .filter { it.appId in canonicalIds }
            .associateBy { it.appId }

        val missing = canonical.filter { it.id !in preserved.keys }
        val hasLabelMismatch = canonical.any { descriptor ->
            val current = preserved[descriptor.id]
            current != null && current.label != descriptor.title
        }
        val seenSlots = mutableSetOf<Pair<Int, Int>>()
        val hasSlotIssue = preserved.values.any { icon ->
            icon.gridCol < 0 || icon.gridRow < 0 || !seenSlots.add(icon.gridCol to icon.gridRow)
        }
        val needsMigration =
            existing.isEmpty() ||
                currentVersion < targetVersion ||
                idsToRemove.isNotEmpty() ||
                missing.isNotEmpty() ||
                hasLabelMismatch ||
                hasSlotIssue

        if (!needsMigration) {
            return DesktopIconMigrationPlan(
                idsToRemove = emptyList(),
                iconsToUpsert = emptyList(),
                requiresUpdate = false
            )
        }

        val occupied = preserved.values
            .filter { it.gridCol >= 0 && it.gridRow >= 0 }
            .map { it.gridCol to it.gridRow }
            .toMutableSet()
        val claimedSlots = mutableSetOf<Pair<Int, Int>>()

        fun nextFreeSlot(preferredCol: Int, preferredRow: Int): Pair<Int, Int> {
            val safeCol = preferredCol.coerceAtLeast(0)
            val safeRow = preferredRow.coerceAtLeast(0)
            if ((safeCol to safeRow) !in occupied) return safeCol to safeRow
            for (row in 0..32) {
                val candidate = safeCol to row
                if (candidate !in occupied) return candidate
            }
            for (col in 0..16) {
                for (row in 0..32) {
                    val candidate = col to row
                    if (candidate !in occupied) return candidate
                }
            }
            return safeCol to safeRow
        }

        val upserts = mutableListOf<DesktopIconEntity>()
        canonical.forEachIndexed { index, descriptor ->
            val existingIcon = preserved[descriptor.id]
            if (existingIcon != null) {
                val currentSlot = existingIcon.gridCol to existingIcon.gridRow
                val needsRelocation =
                    existingIcon.gridCol < 0 ||
                        existingIcon.gridRow < 0 ||
                        currentSlot in claimedSlots
                val (targetCol, targetRow) = if (needsRelocation) {
                    nextFreeSlot(0, index)
                } else {
                    currentSlot
                }
                occupied += targetCol to targetRow
                claimedSlots += targetCol to targetRow
                if (needsRelocation || existingIcon.label != descriptor.title) {
                    upserts += existingIcon.copy(
                        label = descriptor.title,
                        gridCol = targetCol,
                        gridRow = targetRow
                    )
                }
            } else {
                val (col, row) = nextFreeSlot(0, index)
                occupied += col to row
                claimedSlots += col to row
                upserts += DesktopIconEntity(
                    appId = descriptor.id,
                    label = descriptor.title,
                    gridCol = col,
                    gridRow = row
                )
            }
        }

        return DesktopIconMigrationPlan(
            idsToRemove = idsToRemove,
            iconsToUpsert = upserts,
            requiresUpdate = idsToRemove.isNotEmpty() || upserts.isNotEmpty() || currentVersion < targetVersion
        )
    }
}

object DesktopCatalog {
    const val SHORTCUTS_VERSION: Int = BuiltInAppRegistry.DESKTOP_SHORTCUTS_VERSION

    /** Single source of truth: derived directly from BuiltInAppRegistry.desktopShortcuts. */
    val apps: List<DesktopAppShortcut>
        get() = BuiltInAppRegistry.desktopShortcuts.mapIndexed { index, app ->
            DesktopAppShortcut(
                appId = app.id,
                label = app.title,
                category = app.category,
                defaultCol = 0,
                defaultRow = index
            )
        }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopWallpaperLayer.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Layer wallpaper Windows-inspired dengan gradien slate/daylight halus dan scrim keterbacaan.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import kotlin.math.max

@Composable
fun DesktopWallpaperLayer(wallpaper: DesktopWallpaper) {
    val gradientColors = when (wallpaper) {
        DesktopWallpaper.SLATE_DUSK -> listOf(
            Color(0xFF050A1F),
            Color(0xFF0C1B4D),
            Color(0xFF1E1B4B)
        )
        DesktopWallpaper.ALPINE_RIDGE -> listOf(
            Color(0xFF050A1F),
            Color(0xFF0F2D59),
            Color(0xFF164E63)
        )
        DesktopWallpaper.MIST_DAYLIGHT -> listOf(
            Color(0xFFF8FAFC),
            Color(0xFFDBEAFE),
            Color(0xFFE2E8F0)
        )
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.linearGradient(colors = gradientColors))
    ) {
        if (wallpaper != DesktopWallpaper.MIST_DAYLIGHT) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val maxDim = max(size.width, size.height).coerceAtLeast(1f)
                drawRect(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0x383B82F6), Color.Transparent),
                        center = Offset(size.width * 0.12f, size.height * 0.10f),
                        radius = maxDim * 0.65f
                    )
                )
                drawRect(
                    brush = Brush.radialGradient(
                        colors = listOf(Color(0x407C3AED), Color.Transparent),
                        center = Offset(size.width * 0.88f, size.height * 0.88f),
                        radius = maxDim * 0.72f
                    )
                )
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopShortcutsGrid.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Grid ikon desktop drag-and-drop responsif portrait/landscape dengan penyimpanan posisi ke Room.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Apps
import androidx.compose.material.icons.rounded.Computer
import androidx.compose.material.icons.rounded.DeleteSweep
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.RestoreFromTrash
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.Store
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.nexora.data.DesktopIconEntity
import kotlin.math.max
import kotlin.math.roundToInt

@Composable
fun DesktopShortcutsGrid(
    icons: List<DesktopIconEntity>,
    isLightWallpaper: Boolean,
    viewportWidthPx: Float,
    viewportHeightPx: Float,
    onLaunchApp: (appId: String, label: String) -> Unit,
    onMoveIcon: (appId: String, newCol: Int, newRow: Int) -> Unit,
    taskbarReserveDp: Dp = 52.dp
) {
    val density = LocalDensity.current
    val cellW = with(density) { 92.dp.toPx() }
    val cellH = with(density) { 104.dp.toPx() }
    val padX = with(density) { 12.dp.toPx() }
    val padY = with(density) { 12.dp.toPx() }
    val taskbarReservePx = with(density) { taskbarReserveDp.toPx() }
    val maxCols = max(1, ((viewportWidthPx - padX * 2f) / cellW).toInt())
    val maxRows = max(1, ((viewportHeightPx - taskbarReservePx - padY * 2f) / cellH).toInt())

    Box(modifier = Modifier.fillMaxSize()) {
        icons.forEach { entity ->
            key(entity.appId) {
                var dragOffsetX by remember { mutableFloatStateOf(0f) }
                var dragOffsetY by remember { mutableFloatStateOf(0f) }
                val safeCol = entity.gridCol.coerceIn(0, maxCols - 1)
                val safeRow = entity.gridRow.coerceIn(0, maxRows - 1)
                val baseX = padX + safeCol * cellW
                val baseY = padY + safeRow * cellH

                Column(
                    modifier = Modifier
                        .offset {
                            IntOffset(
                                (baseX + dragOffsetX).roundToInt(),
                                (baseY + dragOffsetY).roundToInt()
                            )
                        }
                        .width(84.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .clickable { onLaunchApp(entity.appId, entity.label) }
                        .pointerInput(entity.appId, maxCols, maxRows, cellW, cellH) {
                            detectDragGestures(
                                onDragEnd = {
                                    val targetCol = ((baseX + dragOffsetX - padX) / cellW)
                                        .roundToInt()
                                        .coerceIn(0, maxCols - 1)
                                    val targetRow = ((baseY + dragOffsetY - padY) / cellH)
                                        .roundToInt()
                                        .coerceIn(0, maxRows - 1)
                                    dragOffsetX = 0f
                                    dragOffsetY = 0f
                                    onMoveIcon(entity.appId, targetCol, targetRow)
                                },
                                onDragCancel = {
                                    dragOffsetX = 0f
                                    dragOffsetY = 0f
                                }
                            ) { change, dragAmount ->
                                change.consume()
                                dragOffsetX += dragAmount.x
                                dragOffsetY += dragAmount.y
                            }
                        }
                        .padding(vertical = 8.dp, horizontal = 4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    val (iconVector, iconTint) = when (entity.appId.lowercase()) {
                        "thispc" -> Icons.Rounded.Computer to Color(0xFF2563EB)
                        "files" -> Icons.Rounded.Folder to Color(0xFFD97706)
                        "settings" -> Icons.Rounded.Settings to Color(0xFF0284C7)
                        "controlpanel" -> Icons.Rounded.Tune to Color(0xFF4F46E5)
                        "recycle" -> Icons.Rounded.RestoreFromTrash to Color(0xFF0EA5E9)
                        "taskmanager" -> Icons.Rounded.Speed to Color(0xFF0D9488)
                        "terminal" -> Icons.Rounded.Terminal to Color(0xFF1E293B)
                        "appstore" -> Icons.Rounded.Store to Color(0xFF2563EB)
                        "browser" -> Icons.Rounded.Language to Color(0xFF059669)
                        "uninstaller" -> Icons.Rounded.DeleteSweep to Color(0xFFDC2626)
                        "chrome" -> Icons.Rounded.Language to Color(0xFF059669)
                        else -> Icons.Rounded.Apps to Color(0xFF475569)
                    }
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(iconTint),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = iconVector,
                            contentDescription = entity.label,
                            tint = Color.White,
                            modifier = Modifier.size(26.dp)
                        )
                    }
                    Text(
                        text = entity.label,
                        color = if (isLightWallpaper) Color(0xFF0F172A) else Color(0xFFF8FAFC),
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/StartMenuAndAppDrawer.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Start Menu dan App Drawer dengan pencarian real-time, filter kategori, dan shortcut tema.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.nexora.desktop.apps.BuiltInAppRegistry

@Composable
fun StartMenuAndAppDrawer(
    darkTheme: Boolean,
    isPortrait: Boolean,
    onLaunchApp: (appId: String, label: String) -> Unit,
    onToggleTheme: () -> Unit,
    onDismiss: () -> Unit,
    maxAvailableWidth: Dp = if (isPortrait) 340.dp else 520.dp,
    maxAvailableHeight: Dp = 520.dp
) {
    var query by remember { mutableStateOf("") }
    var showDrawer by remember { mutableStateOf(false) }
    var selectedCategory by remember { mutableStateOf("Semua") }

    val categories = listOf("Semua", "System", "Internet", "Media", "Productivity", "Utilities")
    val filtered = remember(query, selectedCategory) {
        BuiltInAppRegistry.startMenuApps.filter { app ->
            val matchCat = selectedCategory == "Semua" || app.category == selectedCategory
            val matchQuery = query.isBlank() ||
                app.title.contains(query, ignoreCase = true) ||
                app.category.contains(query, ignoreCase = true)
            matchCat && matchQuery
        }
    }

    val panelWidth = minOf(if (isPortrait) 360.dp else 520.dp, maxAvailableWidth).coerceAtLeast(220.dp)
    val panelMaxHeight = minOf(520.dp, maxAvailableHeight).coerceAtLeast(200.dp)

    Surface(
        modifier = Modifier
            .width(panelWidth)
            .heightIn(max = panelMaxHeight),
        shape = MaterialTheme.shapes.large,
        tonalElevation = 12.dp
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Cari aplikasi NEXORA...") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (showDrawer) "App Drawer" else "Disematkan",
                    style = MaterialTheme.typography.titleSmall
                )
                TextButton(onClick = { showDrawer = !showDrawer }) {
                    Text(if (showDrawer) "Grid" else "Semua Aplikasi")
                }
            }

            if (showDrawer) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    categories.forEach { cat ->
                        FilterChip(
                            selected = selectedCategory == cat,
                            onClick = { selectedCategory = cat },
                            label = { Text(cat) }
                        )
                    }
                }
                LazyColumn(
                    modifier = Modifier.weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    items(filtered, key = { it.id }) { app ->
                        TextButton(
                            onClick = {
                                onLaunchApp(app.id, app.title)
                                onDismiss()
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(app.title)
                                Text(app.category, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            } else {
                LazyVerticalGrid(
                    columns = GridCells.Fixed(if (isPortrait) 3 else 4),
                    modifier = Modifier.heightIn(max = 260.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(filtered, key = { it.id }) { app ->
                        FilledTonalButton(
                            onClick = {
                                onLaunchApp(app.id, app.title)
                                onDismiss()
                            }
                        ) {
                            Text(app.title, maxLines = 1)
                        }
                    }
                }
            }

            HorizontalDivider()
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("NEXORA · ARM64 / ARMv7 · API 29+", style = MaterialTheme.typography.labelSmall)
                TextButton(onClick = onToggleTheme) {
                    Text(if (darkTheme) "Mode Terang" else "Mode Gelap")
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/ClockCalendarPopover.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Popover Jam & Kalender bulanan berbasis java.time (native Android 10+ API 29).',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
fun ClockCalendarPopover(
    maxAvailableWidth: Dp = 320.dp,
    maxAvailableHeight: Dp = 460.dp
) {
    var currentMonth by remember { mutableStateOf(YearMonth.now()) }
    val today = remember { LocalDate.now() }
    var currentTime by remember { mutableStateOf(LocalTime.now()) }

    LaunchedEffect(Unit) {
        while (true) {
            currentTime = LocalTime.now()
            delay(1000L)
        }
    }

    val timeFormatter = remember { DateTimeFormatter.ofPattern("HH:mm:ss") }
    val dateFormatter = remember { DateTimeFormatter.ofPattern("EEEE, dd MMMM yyyy", Locale("id", "ID")) }
    val monthFormatter = remember { DateTimeFormatter.ofPattern("MMMM yyyy", Locale("id", "ID")) }
    val panelWidth = minOf(320.dp, maxAvailableWidth).coerceAtLeast(220.dp)
    val panelMaxHeight = minOf(460.dp, maxAvailableHeight).coerceAtLeast(180.dp)

    Surface(
        modifier = Modifier
            .width(panelWidth)
            .heightIn(max = panelMaxHeight),
        shape = MaterialTheme.shapes.large,
        tonalElevation = 12.dp
    ) {
        Column(
            modifier = Modifier
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Column {
                Text(currentTime.format(timeFormatter), style = MaterialTheme.typography.headlineMedium)
                Text(today.format(dateFormatter), style = MaterialTheme.typography.bodySmall)
            }
            HorizontalDivider()
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(currentMonth.format(monthFormatter), style = MaterialTheme.typography.titleSmall)
                Row {
                    TextButton(onClick = { currentMonth = currentMonth.minusMonths(1) }) { Text("<") }
                    TextButton(onClick = { currentMonth = YearMonth.now() }) { Text("Hari Ini") }
                    TextButton(onClick = { currentMonth = currentMonth.plusMonths(1) }) { Text(">") }
                }
            }

            val daysHeader = listOf("S", "S", "R", "K", "J", "S", "M")
            Row(modifier = Modifier.fillMaxWidth()) {
                daysHeader.forEach { d ->
                    Text(
                        text = d,
                        modifier = Modifier.weight(1f),
                        textAlign = TextAlign.Center,
                        style = MaterialTheme.typography.labelSmall
                    )
                }
            }

            val firstDayOffset = (currentMonth.atDay(1).dayOfWeek.value - 1) // Monday=0
            val totalCells = ((firstDayOffset + currentMonth.lengthOfMonth() + 6) / 7) * 7
            for (rowStart in 0 until totalCells step 7) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    for (col in 0 until 7) {
                        val dayNum = rowStart + col - firstDayOffset + 1
                        val inMonth = dayNum in 1..currentMonth.lengthOfMonth()
                        val isToday = inMonth && currentMonth.atDay(dayNum) == today
                        Text(
                            text = if (inMonth) dayNum.toString() else "",
                            modifier = Modifier.weight(1f).padding(vertical = 4.dp),
                            textAlign = TextAlign.Center,
                            fontWeight = if (isToday) FontWeight.Bold else FontWeight.Normal,
                            color = if (isToday) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
                        )
                    }
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/NotificationCenterPanel.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Area notifikasi & Action Center dengan pengaturan cepat tema dan tata letak.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

@Composable
fun NotificationCenterPanel(
    notifications: List<DesktopNotificationItem>,
    darkTheme: Boolean,
    taskbarCentered: Boolean,
    onToggleTheme: () -> Unit,
    onToggleTaskbarAlignment: () -> Unit,
    onDismissItem: (String) -> Unit,
    onClearAll: () -> Unit,
    maxAvailableWidth: Dp = 340.dp,
    maxAvailableHeight: Dp = 520.dp
) {
    val panelWidth = minOf(340.dp, maxAvailableWidth).coerceAtLeast(220.dp)
    val panelMaxHeight = minOf(520.dp, maxAvailableHeight).coerceAtLeast(180.dp)

    Surface(
        modifier = Modifier
            .width(panelWidth)
            .heightIn(max = panelMaxHeight),
        shape = MaterialTheme.shapes.large,
        tonalElevation = 12.dp
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Notifikasi", style = MaterialTheme.typography.titleSmall)
                if (notifications.isNotEmpty()) {
                    TextButton(onClick = onClearAll) { Text("Hapus Semua") }
                }
            }

            if (notifications.isEmpty()) {
                Text(
                    text = "Tidak ada notifikasi baru.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.7f)
                )
            } else {
                LazyColumn(
                    modifier = Modifier.weight(1f, fill = false),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(notifications, key = { it.id }) { item ->
                        Surface(
                            tonalElevation = 2.dp,
                            shape = MaterialTheme.shapes.medium
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(item.title, style = MaterialTheme.typography.labelMedium)
                                    Text(item.message, style = MaterialTheme.typography.bodySmall)
                                }
                                TextButton(onClick = { onDismissItem(item.id) }) { Text("Tutup") }
                            }
                        }
                    }
                }
            }

            HorizontalDivider()
            Text("Pengaturan Cepat", style = MaterialTheme.typography.labelMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilledTonalButton(onClick = onToggleTheme, modifier = Modifier.weight(1f)) {
                    Text(if (darkTheme) "Tema: Gelap" else "Tema: Terang")
                }
                FilledTonalButton(onClick = onToggleTaskbarAlignment, modifier = Modifier.weight(1f)) {
                    Text(if (taskbarCentered) "Bar: Tengah" else "Bar: Kiri")
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/test/java/com/nexora/desktop/ui/DesktopIconMigrationTest.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Unit test JUnit untuk migrasi non-destruktif ikon desktop dari katalog developer lama ke BuiltInAppRegistry.',
    content: `package com.nexora.desktop.ui

import com.nexora.data.DesktopIconEntity
import com.nexora.desktop.apps.BuiltInAppRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DesktopIconMigrationTest {

    private fun applyPlan(
        existing: List<DesktopIconEntity>,
        plan: DesktopIconMigrationPlan
    ): List<DesktopIconEntity> {
        val afterRemove = existing
            .filterNot { it.appId in plan.idsToRemove.toSet() }
            .associateBy { it.appId }
            .toMutableMap()
        plan.iconsToUpsert.forEach { afterRemove[it.appId] = it }
        return afterRemove.values.toList()
    }

    @Test
    fun freshInstallSeedsCanonicalDesktopShortcutsInOrder() {
        val expectedCanonical = BuiltInAppRegistry.desktopShortcuts
        val plan = DesktopIconMigration.planMigration(existing = emptyList(), currentVersion = 1)
        assertTrue(plan.requiresUpdate)
        assertTrue(plan.idsToRemove.isEmpty())
        assertEquals(
            expectedCanonical.map { it.id },
            plan.iconsToUpsert.map { it.appId }
        )
        assertEquals(
            expectedCanonical.map { it.title },
            plan.iconsToUpsert.map { it.label }
        )
        assertEquals(
            List(expectedCanonical.size) { 0 },
            plan.iconsToUpsert.map { it.gridCol }
        )
        assertEquals(
            expectedCanonical.indices.toList(),
            plan.iconsToUpsert.map { it.gridRow }
        )
        assertEquals(
            expectedCanonical.size,
            plan.iconsToUpsert.map { it.gridCol to it.gridRow }.toSet().size
        )
    }

    @Test
    fun legacyDeveloperIconsAreRemovedAndNewShortcutsAdded() {
        val legacy = listOf(
            DesktopIconEntity("files", "File Manager", 0, 0),
            DesktopIconEntity("runtime", "Runtime Manager", 0, 1),
            DesktopIconEntity("apk", "APK Manager", 0, 2),
            DesktopIconEntity("gpu", "GPU Inspector", 0, 3),
            DesktopIconEntity("sysinfo", "System Info", 1, 0),
            DesktopIconEntity("settings", "Settings", 1, 1),
            DesktopIconEntity("roadmap", "Build & CI", 1, 2),
            DesktopIconEntity("chrome", "Chrome", 1, 3),
        )
        val plan = DesktopIconMigration.planMigration(existing = legacy, currentVersion = 1)
        assertTrue(plan.requiresUpdate)
        assertEquals(
            setOf("runtime", "apk", "gpu", "sysinfo", "roadmap", "chrome"),
            plan.idsToRemove.toSet()
        )
        val migrated = applyPlan(legacy, plan)
        assertEquals(
            BuiltInAppRegistry.desktopIconIds,
            migrated.map { it.appId }.toSet()
        )
        // Canonical icons that overlapped legacy records keep their positions and update labels
        val byId = migrated.associateBy { it.appId }
        assertEquals(0 to 0, byId.getValue("files").let { it.gridCol to it.gridRow })
        assertEquals("File Explorer", byId.getValue("files").label)
        assertEquals(1 to 1, byId.getValue("settings").let { it.gridCol to it.gridRow })
        assertEquals(
            migrated.size,
            migrated.map { it.gridCol to it.gridRow }.toSet().size
        )
        // Migration is idempotent once applied at the current canonical version
        val secondPass = DesktopIconMigration.planMigration(
            existing = migrated,
            currentVersion = BuiltInAppRegistry.DESKTOP_SHORTCUTS_VERSION
        )
        assertFalse(secondPass.requiresUpdate)
        assertTrue(secondPass.idsToRemove.isEmpty())
        assertTrue(secondPass.iconsToUpsert.isEmpty())
    }

    @Test
    fun preservesUserArrangedPositionsWithoutSlotCollision() {
        val existing = listOf(
            DesktopIconEntity("runtime", "Runtime Manager", 0, 0),
            DesktopIconEntity("chrome", "Chrome", 2, 1),
            DesktopIconEntity("thispc", "This PC", 0, 2),
            DesktopIconEntity("settings", "Settings", 3, 1),
            DesktopIconEntity("uninstaller", "Uninstaller", 0, 0),
        )
        val plan = DesktopIconMigration.planMigration(existing = existing, currentVersion = 1)
        assertTrue(plan.requiresUpdate)
        assertEquals(setOf("runtime", "chrome"), plan.idsToRemove.toSet())
        // Existing canonical icons keep their exact user-arranged positions (not re-upserted)
        val upsertedIds = plan.iconsToUpsert.map { it.appId }.toSet()
        assertFalse("thispc" in upsertedIds)
        assertFalse("settings" in upsertedIds)
        assertFalse("uninstaller" in upsertedIds)
        assertEquals(
            BuiltInAppRegistry.desktopIconIds - setOf("thispc", "settings", "uninstaller"),
            upsertedIds
        )
        val reservedSlots = setOf(0 to 2, 3 to 1, 0 to 0)
        val newSlots = plan.iconsToUpsert.map { it.gridCol to it.gridRow }
        assertEquals(newSlots.size, newSlots.toSet().size)
        assertTrue(newSlots.none { it in reservedSlots })
        val migrated = applyPlan(existing, plan)
        assertEquals(
            BuiltInAppRegistry.desktopIconIds,
            migrated.map { it.appId }.toSet()
        )
        assertEquals(
            migrated.size,
            migrated.map { it.gridCol to it.gridRow }.toSet().size
        )
    }

    @Test
    fun upToDateCanonicalDesktopSkipsMigration() {
        val current = BuiltInAppRegistry.desktopShortcuts.mapIndexed { index, descriptor ->
            DesktopIconEntity(descriptor.id, descriptor.title, 0, index)
        }
        val plan = DesktopIconMigration.planMigration(
            existing = current,
            currentVersion = BuiltInAppRegistry.DESKTOP_SHORTCUTS_VERSION
        )
        assertFalse(plan.requiresUpdate)
        assertTrue(plan.idsToRemove.isEmpty())
        assertTrue(plan.iconsToUpsert.isEmpty())
    }
}
`,
  },
];
