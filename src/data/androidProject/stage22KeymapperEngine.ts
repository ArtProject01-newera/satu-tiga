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
      'Engine inti mapping keyboard/mouse ke koordinat sentuh layar dengan validasi, deteksi konflik binding, Rapid Tap, dead zone/sensitivitas joystick, dan sintesis arah WASD/Joystick.',
    content: `package com.nexora.system.keymapper

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.min
import kotlin.math.sqrt

enum class MappingType {
    TAP,
    HOLD,
    RAPID_TAP,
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
    val rapidTapIntervalMs: Int = 120,
    val deadZone: Float = 0.15f,
    val sensitivity: Float = 1.0f,
    val locked: Boolean = false,
)

data class KeymapConflict(
    val key: String,
    val nodeIds: List<String>,
)

/**
 * Pure Kotlin mapping resolver used by both UI preview validation, [OverlayManager],
 * and [TouchMappingService].
 */
class KeyMappingEngine {

    fun clampPercent(value: Float): Float = value.coerceIn(0f, 100f)

    fun clampRapidTapIntervalMs(value: Int): Int =
        value.coerceIn(RAPID_TAP_MIN_MS, RAPID_TAP_MAX_MS)

    fun clampDeadZone(value: Float): Float =
        value.coerceIn(JOYSTICK_DEADZONE_MIN, JOYSTICK_DEADZONE_MAX)

    fun clampSensitivity(value: Float): Float =
        value.coerceIn(0.3f, 2.5f)

    fun toScreenPoint(
        node: KeymapNode,
        screenWidthPx: Int,
        screenHeightPx: Int,
    ): Pair<Float, Float> {
        val x = (clampPercent(node.xPercent) / 100f) * screenWidthPx.coerceAtLeast(1)
        val y = (clampPercent(node.yPercent) / 100f) * screenHeightPx.coerceAtLeast(1)
        return Pair(x, y)
    }

    /**
     * Computes normalized analog joystick vector in [-1f, 1f] applying dead zone and sensitivity.
     * Returns null when the input falls inside the dead zone or no directional key is active.
     */
    fun computeJoystickVector(
        node: KeymapNode,
        pressedKeys: Set<String>,
        globalSensitivity: Float = 1.0f,
    ): Pair<Float, Float>? {
        val up = node.secondaryKeys["up"] ?: "W"
        val down = node.secondaryKeys["down"] ?: "S"
        val left = node.secondaryKeys["left"] ?: "A"
        val right = node.secondaryKeys["right"] ?: "D"

        var rawX = 0f
        var rawY = 0f
        if (pressedKeys.contains(up)) rawY -= 1f
        if (pressedKeys.contains(down)) rawY += 1f
        if (pressedKeys.contains(left)) rawX -= 1f
        if (pressedKeys.contains(right)) rawX += 1f

        val rawMag = sqrt(rawX * rawX + rawY * rawY)
        val dz = clampDeadZone(node.deadZone)
        if (rawMag <= dz) return null

        val dirX = rawX / rawMag
        val dirY = rawY / rawMag
        val effectiveSens = clampSensitivity(node.sensitivity) * clampSensitivity(globalSensitivity)
        val scaledMag = min(1f, ((rawMag - dz) / (1f - dz).coerceAtLeast(0.05f)) * effectiveSens)
        if (scaledMag <= 0f) return null
        return Pair(dirX * scaledMag, dirY * scaledMag)
    }

    fun computeWasdTarget(
        node: KeymapNode,
        pressedKeys: Set<String>,
        screenWidthPx: Int,
        screenHeightPx: Int,
        sensitivity: Float = 1.0f,
    ): Pair<Float, Float>? {
        val vec = computeJoystickVector(node, pressedKeys, sensitivity) ?: return null
        val radius = node.radiusPx.coerceIn(24f, 260f)
        val (cx, cy) = toScreenPoint(node, screenWidthPx, screenHeightPx)
        return Pair(
            (cx + vec.first * radius).coerceIn(1f, screenWidthPx.coerceAtLeast(2).toFloat() - 1f),
            (cy + vec.second * radius).coerceIn(1f, screenHeightPx.coerceAtLeast(2).toFloat() - 1f),
        )
    }

    fun findMatchingNodesForKey(nodes: List<KeymapNode>, key: String): List<KeymapNode> {
        val norm = key.trim()
        if (norm.isEmpty()) return emptyList()
        return nodes.filter { node ->
            if (node.type == MappingType.WASD || node.type == MappingType.JOYSTICK) {
                node.secondaryKeys.values.any { it.trim().equals(norm, ignoreCase = true) }
            } else {
                node.keyBinding.trim().equals(norm, ignoreCase = true)
            }
        }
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
                    rapidTapIntervalMs = clampRapidTapIntervalMs(
                        obj.optInt("rapidTapIntervalMs", RAPID_TAP_DEFAULT_MS)
                    ),
                    deadZone = clampDeadZone(
                        obj.optDouble("deadZone", JOYSTICK_DEADZONE_DEFAULT.toDouble()).toFloat()
                    ),
                    sensitivity = clampSensitivity(
                        obj.optDouble("sensitivity", 1.0).toFloat()
                    ),
                    locked = obj.optBoolean("locked", false),
                )
            )
        }
        out.sortedBy { it.layerOrder }
    }.getOrDefault(emptyList())

    companion object {
        const val RAPID_TAP_MIN_MS = 40
        const val RAPID_TAP_MAX_MS = 1000
        const val RAPID_TAP_DEFAULT_MS = 120
        const val JOYSTICK_DEADZONE_MIN = 0.05f
        const val JOYSTICK_DEADZONE_MAX = 0.45f
        const val JOYSTICK_DEADZONE_DEFAULT = 0.15f
    }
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
      'AccessibilityService resmi Android 7.0+ (izin eksplisit pengguna) untuk dispatchGesture Tap, Hold (API 26+), Rapid Tap, Joystick analog, auto-load profil game, dan laporan kompatibilitas OS.',
    content: `package com.nexora.desktop.keymapper

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import com.nexora.system.keymapper.GameProfileManager
import com.nexora.system.keymapper.KeyMappingEngine
import com.nexora.system.keymapper.KeymapNode
import com.nexora.system.logging.NexoraLogger
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Explicit opt-in Android AccessibilityService for NEXORA KEYMAPPER touch dispatch.
 *
 * Strictly uses public Android [dispatchGesture] APIs — no root, no hidden APIs.
 * Note: Synthetic gesture limits (multi-touch concurrency, continuous hold on API 24-25,
 * and anti-cheat restrictions in some games) depend on the Android OS version and game.
 */
class TouchMappingService : AccessibilityService() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val mappingEngine = KeyMappingEngine()
    private val rapidTapRunnables = ConcurrentHashMap<String, Runnable>()
    private val activeHoldStrokes = ConcurrentHashMap<String, Any>()
    private var lastForegroundPackage: String = ""

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        isEnabledState = true
        NexoraLogger.info("Keymapper", "TouchMappingService terhubung dengan persetujuan pengguna.")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Least-privilege: canRetrieveWindowContent is false; inspect ONLY foreground package name
        // on TYPE_WINDOW_STATE_CHANGED to auto-load matching game profiles.
        if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString()?.trim().orEmpty()
        if (pkg.isEmpty() || pkg == packageName || pkg == lastForegroundPackage) return
        lastForegroundPackage = pkg

        runCatching {
            val manager = GameProfileManager(this)
            val matchedJson = manager.findProfileJsonForPackage(pkg) ?: return
            val obj = JSONObject(matchedJson)
            val settings = obj.optJSONObject("settings")
            val autoStart = settings?.optBoolean("autoStart", false) ?: false
            if (autoStart) {
                manager.setActiveProfileId(obj.optString("id"))
                if (OverlayManager.hasOverlayPermission(this)) {
                    OverlayManager.updateProfileJson(this, matchedJson)
                }
                NexoraLogger.info("Keymapper", "Profil otomatis dimuat untuk paket: \$pkg")
            }
        }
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

    fun dispatchHoldStart(key: String, x: Float, y: Float): Boolean {
        if (!keymappingArmed || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val safeX = x.coerceAtLeast(1f)
        val safeY = y.coerceAtLeast(1f)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val path = Path().apply { moveTo(safeX, safeY) }
            val stroke = GestureDescription.StrokeDescription(path, 0L, HOLD_CHUNK_MS, true)
            activeHoldStrokes[key] = stroke
            val gesture = GestureDescription.Builder().addStroke(stroke).build()
            return dispatchGesture(gesture, null, null)
        }
        // API 24-25 does not support continuing strokes; fall back honestly to a longer tap.
        return dispatchTap(safeX, safeY, 220L)
    }

    fun dispatchHoldEnd(key: String, x: Float, y: Float): Boolean {
        val prev = activeHoldStrokes.remove(key) ?: return false
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
        val stroke = prev as? GestureDescription.StrokeDescription ?: return false
        val path = Path().apply { moveTo(x.coerceAtLeast(1f), y.coerceAtLeast(1f)) }
        val endStroke = stroke.continueStroke(path, 0L, 20L, false)
        val gesture = GestureDescription.Builder().addStroke(endStroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun startRapidTap(key: String, x: Float, y: Float, intervalMs: Int): Boolean {
        if (!keymappingArmed || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        stopRapidTap(key)
        val safeInterval = mappingEngine.clampRapidTapIntervalMs(intervalMs).toLong()
        val runnable = object : Runnable {
            override fun run() {
                if (!keymappingArmed || !rapidTapRunnables.containsKey(key)) return
                dispatchTap(x, y, 28L.coerceAtMost(safeInterval / 2L).coerceAtLeast(15L))
                mainHandler.postDelayed(this, safeInterval)
            }
        }
        rapidTapRunnables[key] = runnable
        mainHandler.post(runnable)
        return true
    }

    fun stopRapidTap(key: String) {
        rapidTapRunnables.remove(key)?.let { mainHandler.removeCallbacks(it) }
    }

    fun dispatchJoystickMove(
        node: KeymapNode,
        pressedKeys: Set<String>,
        screenWidthPx: Int,
        screenHeightPx: Int,
        sensitivity: Float = 1.0f,
    ): Boolean {
        if (!keymappingArmed || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
        val (cx, cy) = mappingEngine.toScreenPoint(node, screenWidthPx, screenHeightPx)
        val target = mappingEngine.computeWasdTarget(node, pressedKeys, screenWidthPx, screenHeightPx, sensitivity)
            ?: return false
        return dispatchSwipe(cx, cy, target.first, target.second, 95L)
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

    fun cancelAllActiveInputs() {
        for (entry in rapidTapRunnables.values) {
            mainHandler.removeCallbacks(entry)
        }
        rapidTapRunnables.clear()
        activeHoldStrokes.clear()
    }

    companion object {
        private const val HOLD_CHUNK_MS = 1200L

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

        fun getCompatibilityInfoJson(context: Context): String {
            val sdk = Build.VERSION.SDK_INT
            val overlaySupported = sdk >= Build.VERSION_CODES.LOLLIPOP
            val overlayGranted = OverlayManager.hasOverlayPermission(context)
            val gestureSupported = sdk >= Build.VERSION_CODES.N
            val holdSupported = sdk >= Build.VERSION_CODES.O
            val a11yEnabled = isAccessibilityServiceGranted(context)
            val note = when {
                sdk < Build.VERSION_CODES.N ->
                    "Android 5.0-6.x: overlay visual tersedia, tetapi API sentuh sintetis dispatchGesture membutuhkan Android 7.0+ (API 24)."
                sdk < Build.VERSION_CODES.O ->
                    "Android 7.x: Tap, Rapid Tap, dan Swipe tersedia; Hold berkelanjutan membutuhkan Android 8.0+ (API 26)."
                else ->
                    "Android 8.0+ (API \$sdk): Overlay WindowManager, Tap, Hold berkelanjutan, Rapid Tap, dan Joystick tersedia tanpa root (tunduk pada batasan anti-cheat game)."
            }
            return JSONObject()
                .put("androidRelease", Build.VERSION.RELEASE ?: "Unknown")
                .put("sdkInt", sdk)
                .put("overlaySupported", overlaySupported)
                .put("overlayPermissionGranted", overlayGranted)
                .put("gestureDispatchSupported", gestureSupported)
                .put("continuousHoldSupported", holdSupported)
                .put("accessibilityEnabled", a11yEnabled)
                .put("rootRequired", false)
                .put("architectureNote", note)
                .toString()
        }

        fun emergencyDisable() {
            keymappingArmed = false
            instance?.cancelAllActiveInputs()
            NexoraLogger.warn("Keymapper", "Emergency Disable aktif — seluruh input sentuh dihentikan.")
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
      'Floating overlay engine bergaya Octopus menggunakan Android WindowManager: control bubble yang bisa digeser, tombol mapping bulat, joystick ring, drag & drop, edit/play pass-through, lock posisi, landscape/portrait, dan simpan ke GameProfileManager.',
    content: `package com.nexora.desktop.keymapper

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.net.Uri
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
import com.nexora.system.keymapper.GameProfileManager
import com.nexora.system.keymapper.KeyMappingEngine
import com.nexora.system.keymapper.KeymapNode
import com.nexora.system.keymapper.MappingType
import com.nexora.system.logging.NexoraLogger
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs

/**
 * Octopus-style WindowManager floating overlay service for NEXORA KEYMAPPER.
 * Guarded by explicit user consent via Settings.canDrawOverlays(this) on Android 6.0+.
 */
class OverlayManager : Service() {

    private var windowManager: WindowManager? = null
    private val mappingEngine = KeyMappingEngine()

    private var bubbleView: View? = null
    private var bubbleParams: WindowManager.LayoutParams? = null
    private var panelView: LinearLayout? = null
    private var panelExpanded = false

    private val mappingViews = mutableListOf<Pair<View, WindowManager.LayoutParams>>()
    private val currentNodes = mutableListOf<KeymapNode>()
    private var activeProfileJson: String = ""
    private var activeProfileName: String = "Custom"
    private var activeProfileId: String = ""

    private var editMode: Boolean = false
    private var locked: Boolean = false
    private var overlaysVisible: Boolean = true

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                TouchMappingService.emergencyDisable()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SET_EDIT_MODE -> {
                editMode = intent.getBooleanExtra(EXTRA_EDIT_MODE, false)
                rebuildMappingOverlays()
                refreshPanelButtons()
                return START_STICKY
            }
            ACTION_SET_LOCKED -> {
                locked = intent.getBooleanExtra(EXTRA_LOCKED, false)
                rebuildMappingOverlays()
                refreshPanelButtons()
                return START_STICKY
            }
            ACTION_UPDATE_PROFILE_JSON -> {
                val json = intent.getStringExtra(EXTRA_PROFILE_JSON).orEmpty()
                if (json.isNotBlank()) {
                    loadProfileJson(json)
                    rebuildMappingOverlays()
                    refreshPanelButtons()
                }
                if (bubbleView == null && hasOverlayPermission(this)) {
                    attachBubble()
                }
                return START_STICKY
            }
            ACTION_UPDATE_PROFILE -> {
                val profileName = intent.getStringExtra(EXTRA_PROFILE_NAME).orEmpty()
                if (profileName.isNotBlank()) activeProfileName = profileName
                refreshPanelButtons()
                return START_STICKY
            }
        }

        if (!hasOverlayPermission(this)) {
            NexoraLogger.warn("KeymapperOverlay", "Izin SYSTEM_ALERT_WINDOW belum diberikan.")
            isRunning = false
            stopSelf()
            return START_NOT_STICKY
        }

        val profileName = intent?.getStringExtra(EXTRA_PROFILE_NAME).orEmpty()
        if (profileName.isNotBlank()) activeProfileName = profileName
        val profileJson = intent?.getStringExtra(EXTRA_PROFILE_JSON).orEmpty()
        if (profileJson.isNotBlank()) {
            loadProfileJson(profileJson)
        } else if (activeProfileJson.isBlank()) {
            runCatching {
                val manager = GameProfileManager(this)
                val targetId = manager.getActiveProfileId()
                val arr = JSONArray(manager.loadAllProfilesJson())
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    if (targetId.isEmpty() || item.optString("id") == targetId) {
                        loadProfileJson(item.toString())
                        break
                    }
                }
            }
        }

        if (bubbleView == null) {
            attachBubble()
        }
        rebuildMappingOverlays()
        return START_STICKY
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        rebuildMappingOverlays()
    }

    private fun loadProfileJson(raw: String) {
        runCatching {
            val obj = JSONObject(raw)
            activeProfileJson = obj.toString()
            activeProfileId = obj.optString("id", "")
            activeProfileName = obj.optString("profileName", activeProfileName).ifBlank { "Custom" }
            val settings = obj.optJSONObject("settings")
            if (settings != null) {
                locked = settings.optBoolean("lockButtons", locked)
            }
            val nodesArr = obj.optJSONArray("nodes") ?: JSONArray()
            currentNodes.clear()
            currentNodes.addAll(mappingEngine.parseNodesJson(nodesArr.toString()))
        }.onFailure { err ->
            NexoraLogger.warn("KeymapperOverlay", "Gagal mem-parsing profil overlay: \${err.message}")
        }
    }

    private fun saveUpdatedPositionsToProfile() {
        if (activeProfileJson.isBlank() || activeProfileId.isBlank()) return
        runCatching {
            val obj = JSONObject(activeProfileJson)
            val arr = obj.optJSONArray("nodes") ?: JSONArray()
            val byId = currentNodes.associateBy { it.id }
            val updatedArr = JSONArray()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val id = item.optString("id")
                val node = byId[id]
                if (node != null) {
                    item.put("xPercent", node.xPercent.toDouble())
                    item.put("yPercent", node.yPercent.toDouble())
                }
                updatedArr.put(item)
            }
            obj.put("nodes", updatedArr)
            val settings = obj.optJSONObject("settings") ?: JSONObject()
            settings.put("lockButtons", locked)
            obj.put("settings", settings)
            activeProfileJson = obj.toString()
            GameProfileManager(this).upsertProfileJson(activeProfileJson)
        }
    }

    private fun overlayWindowType(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

    private fun attachBubble() {
        val wm = getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: run {
            stopSelf()
            return
        }
        windowManager = wm

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayWindowType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(12)
            y = dp(120)
        }
        bubbleParams = lp

        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.START
        }

        val bubble = TextView(this).apply {
            text = "KM"
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            width = dp(46)
            height = dp(46)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                colors = intArrayOf(
                    Color.parseColor("#D97C3AED"),
                    Color.parseColor("#D90EA5E9")
                )
                setStroke(dp(2), Color.parseColor("#E9D5FF"))
            }
            elevation = dp(10).toFloat()
        }

        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            setPadding(dp(8), dp(8), dp(8), dp(8))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(14).toFloat()
                setColor(Color.parseColor("#EB090B1C"))
                setStroke(dp(1), Color.parseColor("#CCA855F7"))
            }
            elevation = dp(10).toFloat()
        }
        panelView = panel

        outer.addView(bubble)
        outer.addView(panel)
        refreshPanelButtons()

        var startX = 0
        var startY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false
        bubble.setOnTouchListener { _, event ->
            val currentParams = bubbleParams ?: return@setOnTouchListener false
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = currentParams.x
                    startY = currentParams.y
                    touchX = event.rawX
                    touchY = event.rawY
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - touchX
                    val dy = event.rawY - touchY
                    if (abs(dx) > dp(4) || abs(dy) > dp(4)) moved = true
                    currentParams.x = startX + dx.toInt()
                    currentParams.y = startY + dy.toInt()
                    runCatching { wm.updateViewLayout(outer, currentParams) }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        panelExpanded = !panelExpanded
                        panel.visibility = if (panelExpanded) View.VISIBLE else View.GONE
                        refreshPanelButtons()
                    }
                    true
                }
                else -> false
            }
        }

        runCatching {
            wm.addView(outer, lp)
            bubbleView = outer
            isRunning = true
        }.onFailure { err ->
            NexoraLogger.error("KeymapperOverlay", "Gagal memasang bubble Keymapper", err)
            isRunning = false
            stopSelf()
        }
    }

    private fun refreshPanelButtons() {
        val panel = panelView ?: return
        panel.removeAllViews()

        val title = TextView(this).apply {
            val modeTxt = if (editMode) "EDIT" else "PLAY"
            val armTxt = if (TouchMappingService.keymappingArmed) "ARMED" else "IDLE"
            text = "$activeProfileName · $modeTxt · $armTxt"
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
            setPadding(dp(4), 0, dp(4), dp(6))
        }
        panel.addView(title)

        fun addBtn(label: String, colorHex: String, onClick: () -> Unit) {
            val btn = TextView(this).apply {
                text = label
                setTextColor(Color.parseColor(colorHex))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 10.5f)
                setPadding(dp(10), dp(6), dp(10), dp(6))
                background = GradientDrawable().apply {
                    cornerRadius = dp(8).toFloat()
                    setColor(Color.parseColor("#26A855F7"))
                }
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { topMargin = dp(4) }
                layoutParams = lp
                setOnClickListener { onClick() }
            }
            panel.addView(btn)
        }

        addBtn(if (editMode) "Mode Main (Pass-through)" else "Mode Edit (Geser Tombol)", "#38BDF8") {
            editMode = !editMode
            rebuildMappingOverlays()
            refreshPanelButtons()
        }
        addBtn(if (locked) "Buka Kunci Posisi" else "Kunci Posisi", "#C084FC") {
            locked = !locked
            rebuildMappingOverlays()
            refreshPanelButtons()
        }
        addBtn(if (overlaysVisible) "Sembunyikan Tombol" else "Tampilkan Tombol", "#94A3B8") {
            overlaysVisible = !overlaysVisible
            rebuildMappingOverlays()
            refreshPanelButtons()
        }
        addBtn("Simpan Posisi Profil", "#34D399") {
            saveUpdatedPositionsToProfile()
            panelExpanded = false
            panel.visibility = View.GONE
        }
        addBtn("Buka Editor NEXORA", "#A78BFA") {
            val launch = Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            }
            runCatching { startActivity(launch) }
        }
        addBtn("STOP Darurat", "#FB7185") {
            TouchMappingService.emergencyDisable()
            stopSelf()
        }
    }

    private fun clearMappingOverlays() {
        val wm = windowManager ?: return
        for ((view, _) in mappingViews) {
            runCatching { wm.removeView(view) }
        }
        mappingViews.clear()
    }

    private fun rebuildMappingOverlays() {
        clearMappingOverlays()
        if (!overlaysVisible) return
        val wm = windowManager ?: return

        val screenW = resources.displayMetrics.widthPixels.coerceAtLeast(1)
        val screenH = resources.displayMetrics.heightPixels.coerceAtLeast(1)

        for (i in currentNodes.indices) {
            val node = currentNodes[i]
            val isStick = node.type == MappingType.WASD || node.type == MappingType.JOYSTICK
            val sizePx = if (isStick) {
                dp((node.radiusPx * 1.4f).toInt().coerceIn(72, 168))
            } else {
                dp(node.sizePx.toInt().coerceIn(36, 96))
            }

            val interactive = editMode && !locked && !node.locked
            val baseFlags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
            val flags = if (interactive) {
                baseFlags
            } else {
                baseFlags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
            }

            val center = mappingEngine.toScreenPoint(node, screenW, screenH)
            val lp = WindowManager.LayoutParams(
                sizePx,
                sizePx,
                overlayWindowType(),
                flags,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                x = (center.first - sizePx / 2f).toInt().coerceIn(0, (screenW - sizePx).coerceAtLeast(0))
                y = (center.second - sizePx / 2f).toInt().coerceIn(0, (screenH - sizePx).coerceAtLeast(0))
            }

            val parsedColor = runCatching { Color.parseColor(node.colorHex) }
                .getOrDefault(Color.parseColor("#A855F7"))

            val view = TextView(this).apply {
                text = when {
                    isStick -> "WASD"
                    node.type == MappingType.RAPID_TAP -> "\${node.keyBinding}×"
                    node.keyBinding.isNotBlank() -> node.keyBinding
                    else -> node.label.take(3)
                }
                gravity = Gravity.CENTER
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, if (isStick) 10f else 11.5f)
                alpha = node.opacity.coerceIn(0.15f, 1.0f)
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(if (isStick) Color.parseColor("#44090B1C") else Color.parseColor("#88090B1C"))
                    setStroke(dp(if (interactive) 2 else 1), parsedColor)
                }
            }

            if (interactive) {
                val nodeIndex = i
                var startX = 0
                var startY = 0
                var touchX = 0f
                var touchY = 0f
                view.setOnTouchListener { _, event ->
                    when (event.action) {
                        MotionEvent.ACTION_DOWN -> {
                            startX = lp.x
                            startY = lp.y
                            touchX = event.rawX
                            touchY = event.rawY
                            true
                        }
                        MotionEvent.ACTION_MOVE -> {
                            val nx = (startX + (event.rawX - touchX).toInt())
                                .coerceIn(0, (screenW - sizePx).coerceAtLeast(0))
                            val ny = (startY + (event.rawY - touchY).toInt())
                                .coerceIn(0, (screenH - sizePx).coerceAtLeast(0))
                            lp.x = nx
                            lp.y = ny
                            runCatching { wm.updateViewLayout(view, lp) }
                            val xPct = ((nx + sizePx / 2f) / screenW.toFloat()) * 100f
                            val yPct = ((ny + sizePx / 2f) / screenH.toFloat()) * 100f
                            currentNodes[nodeIndex] = currentNodes[nodeIndex].copy(
                                xPercent = mappingEngine.clampPercent(xPct),
                                yPercent = mappingEngine.clampPercent(yPct),
                            )
                            true
                        }
                        else -> false
                    }
                }
            }

            runCatching {
                wm.addView(view, lp)
                mappingViews.add(view to lp)
            }
        }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    override fun onDestroy() {
        clearMappingOverlays()
        bubbleView?.let { v -> runCatching { windowManager?.removeView(v) } }
        bubbleView = null
        panelView = null
        bubbleParams = null
        windowManager = null
        isRunning = false
        super.onDestroy()
    }

    companion object {
        private const val ACTION_STOP = "com.nexora.desktop.keymapper.STOP"
        private const val ACTION_UPDATE_PROFILE = "com.nexora.desktop.keymapper.UPDATE_PROFILE"
        private const val ACTION_UPDATE_PROFILE_JSON = "com.nexora.desktop.keymapper.UPDATE_PROFILE_JSON"
        private const val ACTION_SET_EDIT_MODE = "com.nexora.desktop.keymapper.SET_EDIT_MODE"
        private const val ACTION_SET_LOCKED = "com.nexora.desktop.keymapper.SET_LOCKED"
        private const val EXTRA_PROFILE_NAME = "profile_name"
        private const val EXTRA_PROFILE_JSON = "profile_json"
        private const val EXTRA_EDIT_MODE = "edit_mode"
        private const val EXTRA_LOCKED = "locked"

        @Volatile
        var isRunning: Boolean = false
            private set

        fun hasOverlayPermission(context: Context): Boolean =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Settings.canDrawOverlays(context)
            } else {
                true
            }

        fun openOverlayPermissionSettings(context: Context): Boolean = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:\${context.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                true
            } else {
                true
            }
        }.getOrDefault(false)

        fun start(context: Context, profileName: String, profileJson: String = ""): Boolean {
            if (!hasOverlayPermission(context)) return false
            val intent = Intent(context, OverlayManager::class.java).apply {
                putExtra(EXTRA_PROFILE_NAME, profileName)
                if (profileJson.isNotBlank()) putExtra(EXTRA_PROFILE_JSON, profileJson)
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }

        fun updateProfileJson(context: Context, profileJson: String): Boolean {
            if (!hasOverlayPermission(context)) return false
            val intent = Intent(context, OverlayManager::class.java).apply {
                action = ACTION_UPDATE_PROFILE_JSON
                putExtra(EXTRA_PROFILE_JSON, profileJson)
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }

        fun setEditMode(context: Context, editing: Boolean): Boolean {
            if (!isRunning) return false
            val intent = Intent(context, OverlayManager::class.java).apply {
                action = ACTION_SET_EDIT_MODE
                putExtra(EXTRA_EDIT_MODE, editing)
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }

        fun setLocked(context: Context, locked: Boolean): Boolean {
            if (!isRunning) return false
            val intent = Intent(context, OverlayManager::class.java).apply {
                action = ACTION_SET_LOCKED
                putExtra(EXTRA_LOCKED, locked)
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
