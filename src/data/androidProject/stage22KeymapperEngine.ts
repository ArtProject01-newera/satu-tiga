import type { SourceFileEntry } from '../types';

export const stage22KeymapperEngineFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/keymapper/InputDeviceManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Deteksi perangkat keyboard & mouse fisik (USB OTG, Bluetooth HID) menggunakan Android InputManager dan InputDevice tanpa data perangkat palsu.',
    content: `package com.nexora.system.keymapper

import android.content.Context
import android.hardware.input.InputManager
import android.os.Build
import android.view.InputDevice
import org.json.JSONArray
import org.json.JSONObject

data class DetectedInputDeviceInfo(
    val id: Int,
    val descriptor: String,
    val name: String,
    val deviceType: String, // "keyboard" | "mouse" | "combo" | "gamepad"
    val transport: String,  // "USB OTG" | "Bluetooth HID" | "Built-in" | "External"
    val isExternal: Boolean,
    val supportsKeys: Boolean,
    val supportsMouseButtons: Boolean,
    val supportsScroll: Boolean,
    val supportsPointerMove: Boolean,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("descriptor", descriptor)
        .put("name", name)
        .put("deviceType", deviceType)
        .put("transport", transport)
        .put("connected", true)
        .put("isExternal", isExternal)
        .put(
            "supportedInputs",
            JSONArray().apply {
                if (supportsKeys) put("keyboard")
                if (supportsMouseButtons) put("mouse_click")
                if (supportsPointerMove) put("mouse_move")
                if (supportsScroll) put("scroll")
            }
        )
}

/**
 * Real Android InputDevice scanner for NEXORA KEYMAPPER.
 * Reports only genuinely connected devices from InputManager (no fabricated peripherals).
 */
class InputDeviceManager(
    context: Context,
    private val onDevicesChanged: ((String) -> Unit)? = null,
) : InputManager.InputDeviceListener {

    private val inputManager: InputManager? =
        (context.applicationContext ?: context).getSystemService(Context.INPUT_SERVICE) as? InputManager
    private var listening = false

    fun startListening() {
        if (listening) return
        val manager = inputManager ?: return
        runCatching {
            manager.registerInputDeviceListener(this, null)
            listening = true
        }
    }

    fun stopListening() {
        if (!listening) return
        inputManager?.let { manager ->
            runCatching { manager.unregisterInputDeviceListener(this) }
        }
        listening = false
    }

    fun getConnectedDevices(): List<DetectedInputDeviceInfo> {
        val ids = runCatching { InputDevice.getDeviceIds() }.getOrDefault(IntArray(0))
        val results = mutableListOf<DetectedInputDeviceInfo>()

        for (id in ids) {
            val device = InputDevice.getDevice(id) ?: continue
            if (device.isVirtual) continue

            val sources = device.sources
            val hasFullKeyboard = (sources and InputDevice.SOURCE_KEYBOARD) == InputDevice.SOURCE_KEYBOARD &&
                device.keyboardType == InputDevice.KEYBOARD_TYPE_ALPHABETIC
            val hasMouse = (sources and InputDevice.SOURCE_MOUSE) == InputDevice.SOURCE_MOUSE ||
                (sources and InputDevice.SOURCE_MOUSE_RELATIVE) == InputDevice.SOURCE_MOUSE_RELATIVE
            val hasGamepad = (sources and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD

            if (!hasFullKeyboard && !hasMouse && !hasGamepad) continue

            val deviceType = when {
                hasFullKeyboard && hasMouse -> "combo"
                hasMouse -> "mouse"
                hasFullKeyboard -> "keyboard"
                else -> "gamepad"
            }

            val isExternal = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                device.isExternal
            } else {
                device.productId != 0 || device.vendorId != 0
            }

            val nameLower = (device.name ?: "").lowercase()
            val transport = when {
                !isExternal -> "Built-in"
                nameLower.contains("bluetooth") || nameLower.contains("hid") -> "Bluetooth HID"
                device.vendorId != 0 || device.productId != 0 -> "USB OTG"
                else -> "External"
            }

            val hasScroll = hasMouse && (device.getMotionRange(android.view.MotionEvent.AXIS_VSCROLL) != null ||
                device.getMotionRange(android.view.MotionEvent.AXIS_HSCROLL) != null)

            results.add(
                DetectedInputDeviceInfo(
                    id = device.id,
                    descriptor = device.descriptor ?: "dev-\${device.id}",
                    name = device.name?.takeIf { it.isNotBlank() } ?: "Input Device #\${device.id}",
                    deviceType = deviceType,
                    transport = transport,
                    isExternal = isExternal,
                    supportsKeys = hasFullKeyboard,
                    supportsMouseButtons = hasMouse,
                    supportsScroll = hasScroll || hasMouse,
                    supportsPointerMove = hasMouse,
                )
            )
        }
        return results
    }

    fun getConnectedDevicesJson(): String {
        val arr = JSONArray()
        for (d in getConnectedDevices()) {
            arr.put(d.toJson())
        }
        return arr.toString()
    }

    override fun onInputDeviceAdded(deviceId: Int) {
        onDevicesChanged?.invoke(getConnectedDevicesJson())
    }

    override fun onInputDeviceRemoved(deviceId: Int) {
        onDevicesChanged?.invoke(getConnectedDevicesJson())
    }

    override fun onInputDeviceChanged(deviceId: Int) {
        onDevicesChanged?.invoke(getConnectedDevicesJson())
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/keymapper/KeyboardEventManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Pelacak input keyboard multi-key (Key Down / Key Up), modifier, function keys, arrow keys, dan dispatch event ke KeyMappingEngine & WebView.',
    content: `package com.nexora.system.keymapper

import android.view.KeyEvent
import org.json.JSONArray
import org.json.JSONObject

/**
 * Tracks simultaneous keyboard keys (A-Z, 0-9, F1-F12, Arrows, Modifiers, Space, Enter, Escape, Tab)
 * and forwards normalized key codes to [KeyMappingEngine] and optional UI listeners.
 */
class KeyboardEventManager(
    private val onKeyEventJson: ((String) -> Unit)? = null,
) {
    private val pressedKeys = LinkedHashSet<String>()

    fun handleKeyEvent(event: KeyEvent): String? {
        val code = normalizeKeyCode(event.keyCode) ?: return null
        val isDown = event.action == KeyEvent.ACTION_DOWN
        val isUp = event.action == KeyEvent.ACTION_UP
        if (!isDown && !isUp) return null

        val isRepeat = isDown && event.repeatCount > 0
        if (isDown) {
            pressedKeys.add(code)
        } else {
            pressedKeys.remove(code)
        }

        val payload = JSONObject()
            .put("type", if (isDown) "key_down" else "key_up")
            .put("key", code)
            .put("androidKeyCode", event.keyCode)
            .put("repeat", isRepeat)
            .put("deviceId", event.deviceId)
            .put("shift", event.isShiftPressed)
            .put("ctrl", event.isCtrlPressed)
            .put("alt", event.isAltPressed)
            .put("pressedKeys", JSONArray(pressedKeys.toList()))
            .put("timestampMs", System.currentTimeMillis())

        if (!isRepeat) {
            onKeyEventJson?.invoke(payload.toString())
        }
        return code
    }

    fun getPressedKeys(): Set<String> = pressedKeys.toSet()

    fun clearPressed() {
        pressedKeys.clear()
    }

    companion object {
        fun normalizeKeyCode(keyCode: Int): String? {
            if (keyCode in KeyEvent.KEYCODE_A..KeyEvent.KEYCODE_Z) {
                return ('A' + (keyCode - KeyEvent.KEYCODE_A)).toString()
            }
            if (keyCode in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9) {
                return ('0' + (keyCode - KeyEvent.KEYCODE_0)).toString()
            }
            if (keyCode in KeyEvent.KEYCODE_F1..KeyEvent.KEYCODE_F12) {
                return "F\${1 + (keyCode - KeyEvent.KEYCODE_F1)}"
            }
            return when (keyCode) {
                KeyEvent.KEYCODE_SPACE -> "Space"
                KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> "Enter"
                KeyEvent.KEYCODE_ESCAPE -> "Escape"
                KeyEvent.KEYCODE_TAB -> "Tab"
                KeyEvent.KEYCODE_SHIFT_LEFT, KeyEvent.KEYCODE_SHIFT_RIGHT -> "Shift"
                KeyEvent.KEYCODE_CTRL_LEFT, KeyEvent.KEYCODE_CTRL_RIGHT -> "Ctrl"
                KeyEvent.KEYCODE_ALT_LEFT, KeyEvent.KEYCODE_ALT_RIGHT -> "Alt"
                KeyEvent.KEYCODE_DPAD_UP -> "ArrowUp"
                KeyEvent.KEYCODE_DPAD_DOWN -> "ArrowDown"
                KeyEvent.KEYCODE_DPAD_LEFT -> "ArrowLeft"
                KeyEvent.KEYCODE_DPAD_RIGHT -> "ArrowRight"
                KeyEvent.KEYCODE_DEL -> "Backspace"
                else -> null
            }
        }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/keymapper/MouseEventManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Penanganan MotionEvent mouse (Left/Right/Middle click, movement delta, scroll wheel) dengan sensitivitas terkonfigurasi.',
    content: `package com.nexora.system.keymapper

import android.view.InputDevice
import android.view.MotionEvent
import org.json.JSONObject

/**
 * Normalizes Android mouse button, hover/movement delta, and scroll wheel events.
 * Uses only public Android MotionEvent APIs without hidden pointer hooks.
 */
class MouseEventManager(
    private val onMouseEventJson: ((String) -> Unit)? = null,
) {
    private var lastX: Float? = null
    private var lastY: Float? = null
    private var lastButtonState = 0
    var sensitivity: Float = 1.0f

    fun handleMotionEvent(event: MotionEvent): Boolean {
        val isMouse = event.isFromSource(InputDevice.SOURCE_MOUSE) ||
            event.isFromSource(InputDevice.SOURCE_MOUSE_RELATIVE)
        if (!isMouse) return false

        when (event.actionMasked) {
            MotionEvent.ACTION_BUTTON_PRESS -> {
                val btn = mapButton(event.actionButton)
                emitButtonEvent("mouse_down", btn, event.x, event.y)
                lastButtonState = event.buttonState
                return true
            }
            MotionEvent.ACTION_BUTTON_RELEASE -> {
                val btn = mapButton(event.actionButton)
                emitButtonEvent("mouse_up", btn, event.x, event.y)
                lastButtonState = event.buttonState
                return true
            }
            MotionEvent.ACTION_SCROLL -> {
                val vScroll = event.getAxisValue(MotionEvent.AXIS_VSCROLL)
                if (vScroll != 0f) {
                    val dir = if (vScroll > 0f) "ScrollUp" else "ScrollDown"
                    onMouseEventJson?.invoke(
                        JSONObject()
                            .put("type", "mouse_scroll")
                            .put("button", dir)
                            .put("deltaY", vScroll.toDouble())
                            .put("x", event.x.toDouble())
                            .put("y", event.y.toDouble())
                            .put("timestampMs", System.currentTimeMillis())
                            .toString()
                    )
                }
                return true
            }
            MotionEvent.ACTION_MOVE, MotionEvent.ACTION_HOVER_MOVE -> {
                val dx = ((lastX?.let { event.x - it } ?: 0f) * sensitivity)
                val dy = ((lastY?.let { event.y - it } ?: 0f) * sensitivity)
                lastX = event.x
                lastY = event.y
                if (dx != 0f || dy != 0f) {
                    onMouseEventJson?.invoke(
                        JSONObject()
                            .put("type", "mouse_move")
                            .put("dx", dx.toDouble())
                            .put("dy", dy.toDouble())
                            .put("x", event.x.toDouble())
                            .put("y", event.y.toDouble())
                            .put("buttonState", event.buttonState)
                            .put("timestampMs", System.currentTimeMillis())
                            .toString()
                    )
                }
                if (event.buttonState != lastButtonState) {
                    lastButtonState = event.buttonState
                }
                return true
            }
        }
        return false
    }

    private fun emitButtonEvent(type: String, button: String, x: Float, y: Float) {
        onMouseEventJson?.invoke(
            JSONObject()
                .put("type", type)
                .put("button", button)
                .put("x", x.toDouble())
                .put("y", y.toDouble())
                .put("timestampMs", System.currentTimeMillis())
                .toString()
        )
    }

    private fun mapButton(button: Int): String = when (button) {
        MotionEvent.BUTTON_PRIMARY -> "MouseLeft"
        MotionEvent.BUTTON_SECONDARY -> "MouseRight"
        MotionEvent.BUTTON_TERTIARY -> "MouseMiddle"
        else -> "MouseButton"
    }

    fun resetTracking() {
        lastX = null
        lastY = null
        lastButtonState = 0
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/keymapper/KeyMappingEngine.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Engine inti mapping keyboard/mouse ke koordinat sentuh layar dengan validasi, deteksi konflik binding, dan sintesis arah WASD/Joystick.',
    content: `package com.nexora.system.keymapper

import org.json.JSONArray
import org.json.JSONObject

enum class MappingType {
    TAP,
    HOLD,
    WASD,
    JOYSTICK,
    MOUSE_AIM,
    ACTION,
    SCROLL,
}

data class KeymapNode(
    val id: String,
    val type: MappingType,
    val label: String,
    val keyBinding: String,
    val secondaryKeys: Map<String, String> = emptyMap(),
    val xPercent: Float,
    val yPercent: Float,
    val sizePx: Float = 56f,
    val radiusPx: Float = 72f,
    val opacity: Float = 0.85f,
    val colorHex: String = "#a855f7",
    val layerOrder: Int = 1,
)

data class KeymapConflict(
    val key: String,
    val nodeIds: List<String>,
)

/**
 * Pure Kotlin mapping resolver used by both UI preview validation and [TouchMappingService].
 */
class KeyMappingEngine {

    fun clampPercent(value: Float): Float = value.coerceIn(0f, 100f)

    fun toScreenPoint(
        node: KeymapNode,
        screenWidthPx: Int,
        screenHeightPx: Int,
    ): Pair<Float, Float> {
        val x = (clampPercent(node.xPercent) / 100f) * screenWidthPx.coerceAtLeast(1)
        val y = (clampPercent(node.yPercent) / 100f) * screenHeightPx.coerceAtLeast(1)
        return Pair(x, y)
    }

    fun computeWasdTarget(
        node: KeymapNode,
        pressedKeys: Set<String>,
        screenWidthPx: Int,
        screenHeightPx: Int,
        sensitivity: Float = 1.0f,
    ): Pair<Float, Float>? {
        val up = node.secondaryKeys["up"] ?: "W"
        val down = node.secondaryKeys["down"] ?: "S"
        val left = node.secondaryKeys["left"] ?: "A"
        val right = node.secondaryKeys["right"] ?: "D"

        var vx = 0f
        var vy = 0f
        if (pressedKeys.contains(up)) vy -= 1f
        if (pressedKeys.contains(down)) vy += 1f
        if (pressedKeys.contains(left)) vx -= 1f
        if (pressedKeys.contains(right)) vx += 1f

        if (vx == 0f && vy == 0f) return null
        val mag = kotlin.math.sqrt(vx * vx + vy * vy)
        val radius = (node.radiusPx * sensitivity.coerceIn(0.3f, 2.0f)).coerceIn(24f, 260f)
        val (cx, cy) = toScreenPoint(node, screenWidthPx, screenHeightPx)
        return Pair(cx + (vx / mag) * radius, cy + (vy / mag) * radius)
    }

    fun detectConflicts(nodes: List<KeymapNode>): List<KeymapConflict> {
        val usage = LinkedHashMap<String, MutableList<String>>()
        for (node in nodes) {
            if (node.type == MappingType.WASD || node.type == MappingType.JOYSTICK) {
                for (k in node.secondaryKeys.values) {
                    val norm = k.trim()
                    if (norm.isNotEmpty()) {
                        usage.getOrPut(norm) { mutableListOf() }.add(node.id)
                    }
                }
            } else {
                val norm = node.keyBinding.trim()
                if (norm.isNotEmpty()) {
                    usage.getOrPut(norm) { mutableListOf() }.add(node.id)
                }
            }
        }
        return usage
            .filter { it.value.size > 1 }
            .map { KeymapConflict(it.key, it.value.toList()) }
    }

    fun parseNodesJson(rawJson: String): List<KeymapNode> = runCatching {
        val arr = JSONArray(rawJson)
        val out = mutableListOf<KeymapNode>()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val typeStr = obj.optString("type", "TAP").uppercase()
            val type = MappingType.values().firstOrNull { it.name == typeStr } ?: MappingType.TAP
            val secondary = mutableMapOf<String, String>()
            val secObj = obj.optJSONObject("secondaryKeys")
            if (secObj != null) {
                val keys = secObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    secondary[k] = secObj.optString(k, "")
                }
            }
            out.add(
                KeymapNode(
                    id = obj.optString("id", "node-\$i"),
                    type = type,
                    label = obj.optString("label", "Key"),
                    keyBinding = obj.optString("keyBinding", ""),
                    secondaryKeys = secondary,
                    xPercent = clampPercent(obj.optDouble("xPercent", 50.0).toFloat()),
                    yPercent = clampPercent(obj.optDouble("yPercent", 50.0).toFloat()),
                    sizePx = obj.optDouble("sizePx", 56.0).toFloat().coerceIn(28f, 160f),
                    radiusPx = obj.optDouble("radiusPx", 72.0).toFloat().coerceIn(24f, 220f),
                    opacity = obj.optDouble("opacity", 0.85).toFloat().coerceIn(0.15f, 1.0f),
                    colorHex = obj.optString("colorHex", "#a855f7"),
                    layerOrder = obj.optInt("layerOrder", i + 1),
                )
            )
        }
        out.sortedBy { it.layerOrder }
    }.getOrDefault(emptyList())
}
`,
  },
  {
    path: 'core/data/src/main/java/com/nexora/data/keymapper/MappingDatabase.kt',
    module: ':core:data',
    language: 'kotlin',
    description:
      'Room Database khusus NEXORA KEYMAPPER untuk menyimpan profil game, posisi tombol X/Y, sensitivitas, dan pengaturan overlay secara permanen.',
    content: `package com.nexora.data.keymapper

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase

@Entity(tableName = "keymap_profiles")
data class KeymapProfileEntity(
    @PrimaryKey val id: String,
    val gamePackageName: String,
    val gameName: String,
    val profileName: String,
    val presetMode: String,
    val mouseSensitivity: Float,
    val movementSensitivity: Float,
    val buttonOpacity: Float,
    val buttonSizeScale: Float,
    val overlayTransparency: Float,
    val showOverlay: Boolean,
    val autoStart: Boolean,
    val disableDuringChat: Boolean,
    val vibrationFeedback: Boolean,
    val mappingsJson: String,
    val updatedAtMs: Long,
)

@Dao
interface KeymapProfileDao {
    @Query("SELECT * FROM keymap_profiles ORDER BY updatedAtMs DESC")
    suspend fun getAll(): List<KeymapProfileEntity>

    @Query("SELECT * FROM keymap_profiles WHERE gamePackageName = :pkg ORDER BY updatedAtMs DESC")
    suspend fun getByPackage(pkg: String): List<KeymapProfileEntity>

    @Query("SELECT * FROM keymap_profiles WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): KeymapProfileEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(profile: KeymapProfileEntity)

    @Query("DELETE FROM keymap_profiles WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM keymap_profiles")
    suspend fun clearAll()
}

@Database(
    entities = [KeymapProfileEntity::class],
    version = 1,
    exportSchema = false,
)
abstract class MappingDatabase : RoomDatabase() {
    abstract fun keymapProfileDao(): KeymapProfileDao

    companion object {
        @Volatile
        private var instance: MappingDatabase? = null

        fun getInstance(context: Context): MappingDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    MappingDatabase::class.java,
                    "nexora_keymapper.db",
                )
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { instance = it }
            }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/keymapper/GameProfileManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Penyimpanan lokal persisten profil NEXORA KEYMAPPER (JSON tervalidasi) lengkap dengan operasi CRUD, duplicate, import/export, dan pemilihan profil aktif.',
    content: `package com.nexora.system.keymapper

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Persistent local manager for NEXORA KEYMAPPER profiles, synced with the WebView UI.
 * Uses SharedPreferences atomic commits so profiles survive app restarts without losing data.
 */
class GameProfileManager(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun loadAllProfilesJson(): String {
        val raw = prefs.getString(KEY_PROFILES_JSON, null)
        if (raw.isNullOrBlank()) return "[]"
        return runCatching {
            JSONArray(raw).toString()
        }.getOrDefault("[]")
    }

    fun saveAllProfilesJson(rawJson: String): Boolean = runCatching {
        val parsed = JSONArray(rawJson)
        prefs.edit()
            .putString(KEY_PROFILES_JSON, parsed.toString())
            .putLong(KEY_UPDATED_AT, System.currentTimeMillis())
            .apply()
        true
    }.getOrDefault(false)

    fun upsertProfileJson(profileJson: String): Boolean = runCatching {
        val incoming = JSONObject(profileJson)
        val id = incoming.optString("id").trim()
        if (id.isEmpty()) return false

        val existing = JSONArray(loadAllProfilesJson())
        val next = JSONArray()
        var replaced = false
        for (i in 0 until existing.length()) {
            val item = existing.optJSONObject(i) ?: continue
            if (item.optString("id") == id) {
                next.put(incoming)
                replaced = true
            } else {
                next.put(item)
            }
        }
        if (!replaced) next.put(incoming)
        prefs.edit()
            .putString(KEY_PROFILES_JSON, next.toString())
            .putLong(KEY_UPDATED_AT, System.currentTimeMillis())
            .apply()
        true
    }.getOrDefault(false)

    fun deleteProfile(profileId: String): Boolean = runCatching {
        val existing = JSONArray(loadAllProfilesJson())
        val next = JSONArray()
        for (i in 0 until existing.length()) {
            val item = existing.optJSONObject(i) ?: continue
            if (item.optString("id") != profileId) next.put(item)
        }
        prefs.edit().putString(KEY_PROFILES_JSON, next.toString()).apply()
        true
    }.getOrDefault(false)

    fun getActiveProfileId(): String =
        prefs.getString(KEY_ACTIVE_PROFILE_ID, "") ?: ""

    fun setActiveProfileId(id: String): Boolean {
        prefs.edit().putString(KEY_ACTIVE_PROFILE_ID, id.trim()).apply()
        return true
    }

    fun findProfileJsonForPackage(packageName: String): String? = runCatching {
        val arr = JSONArray(loadAllProfilesJson())
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (item.optString("gamePackageName") == packageName) {
                return item.toString()
            }
        }
        null
    }.getOrNull()

    companion object {
        private const val PREFS_NAME = "nexora_keymapper_profiles"
        private const val KEY_PROFILES_JSON = "profiles_json"
        private const val KEY_ACTIVE_PROFILE_ID = "active_profile_id"
        private const val KEY_UPDATED_AT = "updated_at_ms"
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/keymapper/TouchMappingService.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'AccessibilityService resmi Android 10+ (izin eksplisit pengguna) untuk dispatchGesture sentuh pada game yang hanya menerima touchscreen, lengkap dengan Emergency Disable.',
    content: `package com.nexora.desktop.keymapper

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import com.nexora.system.logging.NexoraLogger

/**
 * Explicit opt-in Android AccessibilityService for NEXORA KEYMAPPER touch dispatch.
 *
 * Strictly uses public Android [dispatchGesture] APIs — no root, no hidden APIs.
 * Multi-touch limits depend on Android OS/game input handling; users are informed honestly.
 */
class TouchMappingService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        isEnabledState = true
        NexoraLogger.info("Keymapper", "TouchMappingService terhubung dengan persetujuan pengguna.")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Least-privilege: we do not inspect screen content or keystrokes in other apps.
    }

    override fun onInterrupt() {
        emergencyDisable()
    }

    override fun onDestroy() {
        emergencyDisable()
        instance = null
        isEnabledState = false
        super.onDestroy()
    }

    fun dispatchTap(x: Float, y: Float, durationMs: Long = 45L): Boolean {
        if (!keymappingArmed || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val safeX = x.coerceAtLeast(1f)
        val safeY = y.coerceAtLeast(1f)
        val path = Path().apply { moveTo(safeX, safeY) }
        val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs.coerceIn(15L, 600L))
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun dispatchSwipe(
        startX: Float,
        startY: Float,
        endX: Float,
        endY: Float,
        durationMs: Long = 120L,
    ): Boolean {
        if (!keymappingArmed || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val path = Path().apply {
            moveTo(startX.coerceAtLeast(1f), startY.coerceAtLeast(1f))
            lineTo(endX.coerceAtLeast(1f), endY.coerceAtLeast(1f))
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs.coerceIn(30L, 1200L))
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    companion object {
        @Volatile
        var instance: TouchMappingService? = null
            private set

        @Volatile
        var isEnabledState: Boolean = false
            private set

        @Volatile
        var keymappingArmed: Boolean = false

        fun isAccessibilityServiceGranted(context: Context): Boolean {
            if (isEnabledState && instance != null) return true
            val enabled = runCatching {
                Settings.Secure.getString(
                    context.contentResolver,
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
                ).orEmpty()
            }.getOrDefault("")
            val expected = "\${context.packageName}/\${TouchMappingService::class.java.name}"
            return enabled.contains(expected)
        }

        fun openAccessibilitySettings(context: Context): Boolean = runCatching {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        }.getOrDefault(false)

        fun emergencyDisable() {
            keymappingArmed = false
            NexoraLogger.warn("Keymapper", "Emergency Disable aktif — dispatch sentuh dihentikan.")
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/keymapper/OverlayManager.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Floating overlay WindowManager opsional untuk NEXORA KEYMAPPER (Enable/Disable, Edit Layout, Hide/Show, Profile, Device Status, Emergency Stop).',
    content: `package com.nexora.desktop.keymapper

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
 * Optional draggable WindowManager overlay for NEXORA KEYMAPPER.
 * Guarded by explicit user consent via Settings.canDrawOverlays(this).
 */
class OverlayManager : Service() {

    private var windowManager: WindowManager? = null
    private var rootView: View? = null
    private var params: WindowManager.LayoutParams? = null
    private var statusLabel: TextView? = null
    private var controlsContainer: LinearLayout? = null
    private var collapsed = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                TouchMappingService.emergencyDisable()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_UPDATE_PROFILE -> {
                val profileName = intent.getStringExtra(EXTRA_PROFILE_NAME).orEmpty()
                statusLabel?.text = buildStatusText(profileName)
                return START_STICKY
            }
        }
        if (!Settings.canDrawOverlays(this)) {
            NexoraLogger.warn("KeymapperOverlay", "Izin SYSTEM_ALERT_WINDOW belum diberikan.")
            isRunning = false
            stopSelf()
            return START_NOT_STICKY
        }
        val profileName = intent?.getStringExtra(EXTRA_PROFILE_NAME).orEmpty()
        if (rootView == null) {
            attachPanel(profileName)
        } else {
            statusLabel?.text = buildStatusText(profileName)
        }
        return START_STICKY
    }

    private fun buildStatusText(profileName: String): String {
        val armed = if (TouchMappingService.keymappingArmed) "ON" else "OFF"
        val label = profileName.ifBlank { "Custom" }
        return "KM $armed · $label"
    }

    private fun attachPanel(profileName: String) {
        val wm = getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: run {
            stopSelf()
            return
        }
        windowManager = wm

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(14)
            y = dp(128)
        }
        params = lp

        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), dp(8), dp(10), dp(8))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(16).toFloat()
                setColor(Color.parseColor("#EB090B1C"))
                setStroke(dp(1), Color.parseColor("#CCA855F7"))
            }
            elevation = dp(10).toFloat()
        }

        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val status = TextView(this).apply {
            text = buildStatusText(profileName)
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            setPadding(0, 0, dp(8), 0)
        }
        statusLabel = status

        val foldBtn = TextView(this).apply {
            text = "▾"
            setTextColor(Color.parseColor("#C084FC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(4), 0, dp(4), 0)
            setOnClickListener {
                collapsed = !collapsed
                controlsContainer?.visibility = if (collapsed) View.GONE else View.VISIBLE
                text = if (collapsed) "▸" else "▾"
            }
        }

        headerRow.addView(status)
        headerRow.addView(foldBtn)

        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(6), 0, 0)
        }
        controlsContainer = controls

        fun makeAction(label: String, colorHex: String, onClick: () -> Unit): TextView =
            TextView(this).apply {
                text = label
                setTextColor(Color.parseColor(colorHex))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
                setPadding(dp(8), dp(4), dp(8), dp(4))
                background = GradientDrawable().apply {
                    cornerRadius = dp(8).toFloat()
                    setColor(Color.parseColor("#26A855F7"))
                }
                setOnClickListener { onClick() }
            }

        controls.addView(makeAction("Toggle", "#38BDF8") {
            TouchMappingService.keymappingArmed = !TouchMappingService.keymappingArmed
            statusLabel?.text = buildStatusText(profileName)
        })
        controls.addView(makeAction("Edit", "#C084FC") {
            val intent = Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            }
            runCatching { startActivity(intent) }
        })
        controls.addView(makeAction("STOP", "#FB7185") {
            TouchMappingService.emergencyDisable()
            stopSelf()
        })

        outer.addView(headerRow)
        outer.addView(controls)

        var startX = 0
        var startY = 0
        var touchX = 0f
        var touchY = 0f
        outer.setOnTouchListener { _, event ->
            val currentParams = params ?: return@setOnTouchListener false
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = currentParams.x
                    startY = currentParams.y
                    touchX = event.rawX
                    touchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    currentParams.x = startX + (event.rawX - touchX).toInt()
                    currentParams.y = startY + (event.rawY - touchY).toInt()
                    runCatching { wm.updateViewLayout(outer, currentParams) }
                    true
                }
                else -> false
            }
        }

        runCatching {
            wm.addView(outer, lp)
            rootView = outer
            isRunning = true
        }.onFailure { err ->
            NexoraLogger.error("KeymapperOverlay", "Gagal memasang overlay Keymapper", err)
            isRunning = false
            stopSelf()
        }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    override fun onDestroy() {
        rootView?.let { v -> runCatching { windowManager?.removeView(v) } }
        rootView = null
        statusLabel = null
        controlsContainer = null
        windowManager = null
        params = null
        isRunning = false
        super.onDestroy()
    }

    companion object {
        private const val ACTION_STOP = "com.nexora.desktop.keymapper.STOP"
        private const val ACTION_UPDATE_PROFILE = "com.nexora.desktop.keymapper.UPDATE_PROFILE"
        private const val EXTRA_PROFILE_NAME = "profile_name"

        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context, profileName: String): Boolean {
            if (!Settings.canDrawOverlays(context)) return false
            val intent = Intent(context, OverlayManager::class.java).apply {
                putExtra(EXTRA_PROFILE_NAME, profileName)
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }

        fun stop(context: Context): Boolean {
            val intent = Intent(context, OverlayManager::class.java).apply {
                action = ACTION_STOP
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/keymapper/KeymapperActivity.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Entry activity opsional untuk membuka NEXORA KEYMAPPER langsung di dalam desktop NEXORA.',
    content: `package com.nexora.desktop.keymapper

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import com.nexora.desktop.MainActivity

/**
 * Lightweight launcher activity forwarding straight to [MainActivity] with the Keymapper flag.
 */
class KeymapperActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val launch = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(EXTRA_OPEN_KEYMAPPER, true)
        }
        startActivity(launch)
        finish()
    }

    companion object {
        const val EXTRA_OPEN_KEYMAPPER = "nexora_open_keymapper"
    }
}
`,
  },
  {
    path: 'app/src/main/res/xml/keymapper_accessibility_service.xml',
    module: ':app',
    language: 'xml',
    description:
      'Konfigurasi least-privilege AccessibilityService untuk dispatchGesture NEXORA KEYMAPPER dengan izin eksplisit pengguna.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="false"
    android:notificationTimeout="100" />
`,
  },
];
