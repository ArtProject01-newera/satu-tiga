import type { SourceFileEntry } from '../types';

export const stage3WindowManagerFiles: SourceFileEntry[] = [
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowLifecycleController.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description: 'Bridge lifecycle host Android ke WindowManagerEngine tanpa ketergantungan UI Compose.',
    content: `package com.nexora.windowmanager

interface WindowHostLifecycleListener {
    fun onHostStarted()
    fun onHostResumed()
    fun onHostPaused()
    fun onHostStopped()
}

class WindowLifecycleController(
    private val engine: WindowManagerEngine,
    private val onPersistRequested: () -> Unit = {}
) : WindowHostLifecycleListener {

    override fun onHostStarted() {
        engine.onHostResume()
    }

    override fun onHostResumed() {
        engine.onHostResume()
    }

    override fun onHostPaused() {
        engine.onHostPause()
        onPersistRequested()
    }

    override fun onHostStopped() {
        engine.onHostPause()
        onPersistRequested()
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/WindowSnapPreviewOverlay.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Overlay panduan visual snap zone kiri/kanan/penuh saat jendela diseret ke tepi layar.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.nexora.windowmanager.SnapZone

@Composable
fun WindowSnapPreviewOverlay(
    snapZone: SnapZone?,
    maxWidth: Dp,
    usableHeight: Dp
) {
    if (snapZone == null || snapZone == SnapZone.NONE) return

    val targetOffsetX = when (snapZone) {
        SnapZone.RIGHT -> maxWidth / 2f
        else -> 0.dp
    }
    val targetWidth = when (snapZone) {
        SnapZone.MAXIMIZED -> maxWidth
        SnapZone.LEFT, SnapZone.RIGHT -> maxWidth / 2f
        SnapZone.NONE -> 0.dp
    }

    Box(
        modifier = Modifier
            .offset(x = targetOffsetX + 6.dp, y = 6.dp)
            .size(
                width = (targetWidth - 12.dp).coerceAtLeast(0.dp),
                height = (usableHeight - 12.dp).coerceAtLeast(0.dp)
            )
    ) {
        Surface(
            modifier = Modifier.fillMaxSize(),
            shape = RoundedCornerShape(14.dp),
            color = Color(0x332563EB),
            border = BorderStroke(2.dp, Color(0xFF3B82F6))
        ) {}
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/WindowKeyboardHandler.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Penanganan shortcut keyboard fisik/Bluetooth: Alt+Tab, Alt+F4, Meta/Alt+Panah snap, Ctrl+M, dan Escape.',
    content: `package com.nexora.desktop.ui

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.type
import com.nexora.windowmanager.SnapZone
import com.nexora.windowmanager.WindowManagerEngine

fun handleDesktopKeyEvent(
    event: KeyEvent,
    engine: WindowManagerEngine,
    viewportW: Float,
    viewportH: Float,
    onCloseOverlays: () -> Unit,
    onToggleStartMenu: () -> Unit
): Boolean {
    if (event.type != KeyEventType.KeyDown) return false

    val activeId = engine.activeWindowId.value

    return when {
        event.key == Key.Escape -> {
            onCloseOverlays()
            true
        }
        event.isCtrlPressed && event.key == Key.K -> {
            onToggleStartMenu()
            true
        }
        event.isAltPressed && event.key == Key.Tab -> {
            engine.cycleFocus(reverse = event.isShiftPressed)
            true
        }
        (event.isAltPressed && event.key == Key.F4) || (event.isCtrlPressed && event.key == Key.W) -> {
            engine.closeActive()
            true
        }
        (event.isCtrlPressed && event.key == Key.M) || (event.isAltPressed && event.key == Key.M) -> {
            if (activeId != null) engine.minimize(activeId)
            true
        }
        (event.isMetaPressed || event.isAltPressed) && event.key == Key.DirectionLeft -> {
            if (activeId != null) engine.snap(activeId, SnapZone.LEFT, viewportW, viewportH)
            true
        }
        (event.isMetaPressed || event.isAltPressed) && event.key == Key.DirectionRight -> {
            if (activeId != null) engine.snap(activeId, SnapZone.RIGHT, viewportW, viewportH)
            true
        }
        (event.isMetaPressed || event.isAltPressed) && event.key == Key.DirectionUp -> {
            if (activeId != null) engine.snap(activeId, SnapZone.MAXIMIZED, viewportW, viewportH)
            true
        }
        (event.isMetaPressed || event.isAltPressed) && event.key == Key.DirectionDown -> {
            if (activeId != null) {
                val win = engine.windows.value.find { it.id == activeId }
                if (win != null && win.snapZone != SnapZone.NONE) {
                    engine.restore(activeId, viewportW, viewportH)
                } else {
                    engine.minimize(activeId)
                }
            }
            true
        }
        else -> false
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopWindowFrame.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Komponen frame jendela Compose Stage 3 dengan dukungan input touch/mouse drag, 8-edge resize, double-tap maximize/restore, snap preview, fokus & z-order.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import com.nexora.windowmanager.DesktopWindowState
import com.nexora.windowmanager.ResizeEdge
import com.nexora.windowmanager.SnapZone
import com.nexora.windowmanager.WindowLifecycleState
import kotlin.math.roundToInt

@Composable
fun DesktopWindowFrame(
    window: DesktopWindowState,
    isActive: Boolean,
    isPortrait: Boolean,
    maxWidth: Dp,
    usableHeight: Dp,
    viewportWidthPx: Float,
    viewportHeightPx: Float,
    onFocus: () -> Unit,
    onMoveBy: (dx: Float, dy: Float) -> Unit,
    onResizeFromEdge: (edge: ResizeEdge, dx: Float, dy: Float) -> Unit,
    onSnapPreview: (SnapZone?) -> Unit,
    onSnap: (SnapZone) -> Unit,
    onRestore: () -> Unit,
    onMinimize: () -> Unit,
    onToggleMaximize: () -> Unit,
    onClose: () -> Unit,
    detectSnapPreviewZone: (pointerX: Float, pointerY: Float) -> SnapZone?,
    content: @Composable BoxScope.() -> Unit
) {
    val density = LocalDensity.current
    val isMaximized = isPortrait || window.snapZone == SnapZone.MAXIMIZED
    val minWinWidthDp = minOf(300.dp, maxWidth)
    val minWinHeightDp = minOf(220.dp, usableHeight)
    val winWidthDp = if (isMaximized) {
        maxWidth
    } else {
        with(density) { window.rect.width.toDp() }.coerceIn(minWinWidthDp, maxWidth)
    }
    val winHeightDp = if (isMaximized) {
        usableHeight
    } else {
        with(density) { window.rect.height.toDp() }.coerceIn(minWinHeightDp, usableHeight)
    }

    var dragPointerX by remember { mutableFloatStateOf(window.rect.x) }
    var dragPointerY by remember { mutableFloatStateOf(window.rect.y) }
    var pendingSnap by remember { mutableStateOf<SnapZone?>(null) }

    val borderStroke = if (isMaximized) {
        null
    } else if (isActive) {
        BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.65f))
    } else {
        BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))
    }

    val shape = if (isMaximized) RoundedCornerShape(0.dp) else RoundedCornerShape(12.dp)

    Box(
        modifier = Modifier
            .offset {
                if (isMaximized) IntOffset.Zero
                else IntOffset(window.rect.x.roundToInt(), window.rect.y.roundToInt())
            }
            .size(winWidthDp, winHeightDp)
    ) {
        Surface(
            modifier = Modifier
                .fillMaxSize()
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null
                ) { onFocus() },
            shape = shape,
            border = borderStroke,
            shadowElevation = if (isActive) 12.dp else 4.dp,
            tonalElevation = if (isActive) 6.dp else 2.dp
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Title bar: touch + mouse drag, double-tap maximize/restore, focus
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(42.dp)
                        .background(
                            if (isActive) MaterialTheme.colorScheme.surface
                            else MaterialTheme.colorScheme.surface.copy(alpha = 0.85f)
                        )
                        .pointerInput(window.id, isPortrait) {
                            detectTapGestures(
                                onPress = {
                                    onFocus()
                                    tryAwaitRelease()
                                },
                                onDoubleTap = {
                                    if (!isPortrait) onToggleMaximize()
                                }
                            )
                        }
                        .pointerInput(window.id, isPortrait, viewportWidthPx, viewportHeightPx) {
                            if (!isPortrait) {
                                detectDragGestures(
                                    onDragStart = { startOffset ->
                                        onFocus()
                                        dragPointerX = window.rect.x + startOffset.x
                                        dragPointerY = window.rect.y + startOffset.y
                                    },
                                    onDragEnd = {
                                        val snapTarget = pendingSnap
                                        pendingSnap = null
                                        onSnapPreview(null)
                                        if (snapTarget != null) {
                                            onSnap(snapTarget)
                                        }
                                    },
                                    onDragCancel = {
                                        pendingSnap = null
                                        onSnapPreview(null)
                                    }
                                ) { change, dragAmount ->
                                    change.consume()
                                    dragPointerX += dragAmount.x
                                    dragPointerY += dragAmount.y
                                    onMoveBy(dragAmount.x, dragAmount.y)
                                    val zone = detectSnapPreviewZone(dragPointerX, dragPointerY)
                                    pendingSnap = zone
                                    onSnapPreview(zone)
                                }
                            }
                        }
                        .padding(start = 12.dp, end = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = window.title,
                            style = MaterialTheme.typography.titleSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        if (window.lifecycleState == WindowLifecycleState.RESUMED) {
                            Text(
                                text = "Aktif",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                    }

                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (!isPortrait) {
                            TextButton(
                                onClick = { onSnap(SnapZone.LEFT) },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                            ) { Text("L") }
                            TextButton(
                                onClick = { onSnap(SnapZone.RIGHT) },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                            ) { Text("R") }
                        }
                        TextButton(
                            onClick = onMinimize,
                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                        ) { Text("_") }
                        if (!isPortrait) {
                            TextButton(
                                onClick = {
                                    if (window.snapZone != SnapZone.NONE) onRestore()
                                    else onToggleMaximize()
                                },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                            ) { Text(if (isMaximized) "❐" else "□") }
                        }
                        TextButton(
                            onClick = onClose,
                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                        ) { Text("X", color = Color(0xFFEF4444)) }
                    }
                }

                HorizontalDivider()

                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(16.dp),
                    content = content
                )
            }
        }

        // 8-Edge & Corner Resize Handles (floating desktop mode)
        if (!isMaximized) {
            val edgeSize = 8.dp
            val cornerSize = 16.dp

            // Bottom-Right Corner
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .size(cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.SOUTH_EAST, drag.x, drag.y)
                        }
                    }
            )
            // Bottom-Left Corner
            Box(
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .size(cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.SOUTH_WEST, drag.x, drag.y)
                        }
                    }
            )
            // Top-Right Corner
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .size(cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.NORTH_EAST, drag.x, drag.y)
                        }
                    }
            )
            // Top-Left Corner
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .size(cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.NORTH_WEST, drag.x, drag.y)
                        }
                    }
            )
            // Right Edge
            Box(
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .width(edgeSize)
                    .fillMaxHeight()
                    .padding(vertical = cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.EAST, drag.x, 0f)
                        }
                    }
            )
            // Left Edge
            Box(
                modifier = Modifier
                    .align(Alignment.CenterStart)
                    .width(edgeSize)
                    .fillMaxHeight()
                    .padding(vertical = cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.WEST, drag.x, 0f)
                        }
                    }
            )
            // Bottom Edge
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(edgeSize)
                    .padding(horizontal = cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.SOUTH, 0f, drag.y)
                        }
                    }
            )
            // Top Edge
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .height(edgeSize)
                    .padding(horizontal = cornerSize)
                    .pointerInput(window.id) {
                        detectDragGestures { change, drag ->
                            change.consume()
                            onResizeFromEdge(ResizeEdge.NORTH, 0f, drag.y)
                        }
                    }
            )
        }
    }
}
`,
  },
];
