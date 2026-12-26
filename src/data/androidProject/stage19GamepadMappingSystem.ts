import type { SourceFileEntry } from '../types';

export const stage19GamepadMappingSystemFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/gaming/GamepadProfileStore.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Persistent SharedPreferences store for per-game and per-device gamepad mapping profiles (Free Fire, PUBG Mobile, Mobile Legends, Minecraft, Emulator Games, Custom) with JSON validation and reset.',
    content: `package com.nexora.system.gaming

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class GamepadButtonMapping(
    val id: String,
    val label: String,
    val inputKey: String,
    val comboKeys: List<String> = emptyList(),
    val xPercent: Float,
    val yPercent: Float,
    val sizeDp: Float = 52f,
    val opacity: Float = 0.78f,
    val isAnalog: Boolean = false,
)

data class GamepadProfile(
    val id: String,
    val name: String,
    val targetPackage: String?,
    val description: String,
    val glyphLayout: String = "xbox", // "xbox" | "playstation"
    val analogDeadzone: Float = 0.14f,
    val analogSensitivity: Float = 1.0f,
    val invertLeftX: Boolean = false,
    val invertLeftY: Boolean = false,
    val invertRightX: Boolean = false,
    val invertRightY: Boolean = false,
    val overlayOpacity: Float = 0.78f,
    val deviceKey: String? = null,
    val mappings: List<GamepadButtonMapping>,
) {
    fun toJson(): JSONObject {
        val mappingsArr = JSONArray()
        for (m in mappings) {
            mappingsArr.put(
                JSONObject()
                    .put("id", m.id)
                    .put("label", m.label)
                    .put("inputKey", m.inputKey)
                    .put("comboKeys", JSONArray(m.comboKeys))
                    .put("xPercent", m.xPercent.toDouble())
                    .put("yPercent", m.yPercent.toDouble())
                    .put("sizeDp", m.sizeDp.toDouble())
                    .put("opacity", m.opacity.toDouble())
                    .put("isAnalog", m.isAnalog)
            )
        }
        return JSONObject()
            .put("id", id)
            .put("name", name)
            .put("targetPackage", targetPackage ?: JSONObject.NULL)
            .put("description", description)
            .put("glyphLayout", glyphLayout)
            .put("analogDeadzone", analogDeadzone.toDouble())
            .put("analogSensitivity", analogSensitivity.toDouble())
            .put("invertLeftX", invertLeftX)
            .put("invertLeftY", invertLeftY)
            .put("invertRightX", invertRightX)
            .put("invertRightY", invertRightY)
            .put("overlayOpacity", overlayOpacity.toDouble())
            .put("deviceKey", deviceKey ?: JSONObject.NULL)
            .put("mappings", mappingsArr)
    }

    companion object {
        fun fromJson(obj: JSONObject): GamepadProfile? {
            val id = obj.optString("id").trim()
            val name = obj.optString("name").trim()
            if (id.isEmpty() || name.isEmpty() || id.length > 64) return null
            val rawMappings = obj.optJSONArray("mappings") ?: JSONArray()
            val parsedMappings = mutableListOf<GamepadButtonMapping>()
            for (i in 0 until rawMappings.length().coerceAtMost(48)) {
                val item = rawMappings.optJSONObject(i) ?: continue
                val mId = item.optString("id").trim().ifEmpty { "btn_$i" }
                val label = item.optString("label").trim().ifEmpty { mId }
                val inputKey = item.optString("inputKey").trim().ifEmpty { "BTN_A" }
                val combos = mutableListOf<String>()
                val comboArr = item.optJSONArray("comboKeys")
                if (comboArr != null) {
                    for (j in 0 until comboArr.length().coerceAtMost(4)) {
                        val k = comboArr.optString(j).trim()
                        if (k.isNotEmpty()) combos.add(k)
                    }
                }
                parsedMappings.add(
                    GamepadButtonMapping(
                        id = mId,
                        label = label,
                        inputKey = inputKey,
                        comboKeys = combos,
                        xPercent = item.optDouble("xPercent", 50.0).toFloat().coerceIn(0f, 100f),
                        yPercent = item.optDouble("yPercent", 50.0).toFloat().coerceIn(0f, 100f),
                        sizeDp = item.optDouble("sizeDp", 52.0).toFloat().coerceIn(28f, 128f),
                        opacity = item.optDouble("opacity", 0.78).toFloat().coerceIn(0.15f, 1f),
                        isAnalog = item.optBoolean("isAnalog", false),
                    )
                )
            }
            val rawPkg = if (obj.isNull("targetPackage")) null else obj.optString("targetPackage").trim().ifEmpty { null }
            val rawDev = if (obj.isNull("deviceKey")) null else obj.optString("deviceKey").trim().ifEmpty { null }
            return GamepadProfile(
                id = id,
                name = name,
                targetPackage = rawPkg,
                description = obj.optString("description").trim(),
                glyphLayout = if (obj.optString("glyphLayout") == "playstation") "playstation" else "xbox",
                analogDeadzone = obj.optDouble("analogDeadzone", 0.14).toFloat().coerceIn(0f, 0.5f),
                analogSensitivity = obj.optDouble("analogSensitivity", 1.0).toFloat().coerceIn(0.25f, 3.0f),
                invertLeftX = obj.optBoolean("invertLeftX", false),
                invertLeftY = obj.optBoolean("invertLeftY", false),
                invertRightX = obj.optBoolean("invertRightX", false),
                invertRightY = obj.optBoolean("invertRightY", false),
                overlayOpacity = obj.optDouble("overlayOpacity", 0.78).toFloat().coerceIn(0.15f, 1f),
                deviceKey = rawDev,
                mappings = parsedMappings,
            )
        }
    }
}

class GamepadProfileStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getAllProfiles(): List<GamepadProfile> {
        val raw = prefs.getString(KEY_PROFILES_JSON, null)
        val stored = mutableMapOf<String, GamepadProfile>()
        if (!raw.isNullOrBlank()) {
            runCatching {
                val arr = JSONArray(raw)
                for (i in 0 until arr.length()) {
                    val parsed = arr.optJSONObject(i)?.let { GamepadProfile.fromJson(it) }
                    if (parsed != null) stored[parsed.id] = parsed
                }
            }
        }
        val defaults = defaultProfiles()
        val result = mutableListOf<GamepadProfile>()
        for (def in defaults) {
            result.add(stored.remove(def.id) ?: def)
        }
        result.addAll(stored.values)
        return result
    }

    fun getAllProfilesJson(): String {
        val arr = JSONArray()
        for (p in getAllProfiles()) arr.put(p.toJson())
        return JSONObject()
            .put("activeProfileId", getActiveProfileId())
            .put("profiles", arr)
            .toString()
    }

    fun getProfile(profileId: String): GamepadProfile? =
        getAllProfiles().firstOrNull { it.id == profileId }

    fun getActiveProfileId(): String =
        prefs.getString(KEY_ACTIVE_PROFILE_ID, "free-fire") ?: "free-fire"

    fun setActiveProfileId(profileId: String): Boolean {
        if (profileId.isBlank() || profileId.length > 64) return false
        prefs.edit().putString(KEY_ACTIVE_PROFILE_ID, profileId.trim()).apply()
        return true
    }

    fun saveProfileJson(profileJson: String): Boolean {
        val parsed = runCatching { GamepadProfile.fromJson(JSONObject(profileJson)) }.getOrNull()
            ?: return false
        val current = getAllProfiles().associateBy { it.id }.toMutableMap()
        current[parsed.id] = parsed
        val arr = JSONArray()
        for (p in current.values) arr.put(p.toJson())
        prefs.edit().putString(KEY_PROFILES_JSON, arr.toString()).apply()
        return true
    }

    fun resetProfile(profileId: String): Boolean {
        val current = getAllProfiles().associateBy { it.id }.toMutableMap()
        val def = defaultProfiles().firstOrNull { it.id == profileId }
        if (def != null) {
            current[profileId] = def
        } else {
            current.remove(profileId)
        }
        val arr = JSONArray()
        for (p in current.values) arr.put(p.toJson())
        prefs.edit().putString(KEY_PROFILES_JSON, arr.toString()).apply()
        return true
    }

    companion object {
        private const val PREFS_NAME = "nexora_gamepad_profiles"
        private const val KEY_PROFILES_JSON = "profiles_json"
        private const val KEY_ACTIVE_PROFILE_ID = "active_profile_id"

        fun defaultProfiles(): List<GamepadProfile> = listOf(
            GamepadProfile(
                id = "free-fire",
                name = "Free Fire",
                targetPackage = "com.dts.freefireth",
                description = "Tata letak shooter battle royale dengan aim analog kanan, tembak R2, bidik L2, dan lompat/jongkok cepat.",
                analogDeadzone = 0.14f,
                analogSensitivity = 1.25f,
                mappings = listOf(
                    GamepadButtonMapping("move", "Move Stick", "LEFT_STICK", xPercent = 18f, yPercent = 72f, sizeDp = 88f, isAnalog = true),
                    GamepadButtonMapping("aim", "Aim / Camera", "RIGHT_STICK", xPercent = 72f, yPercent = 56f, sizeDp = 82f, isAnalog = true),
                    GamepadButtonMapping("fire", "Fire", "R2", xPercent = 86f, yPercent = 66f, sizeDp = 62f),
                    GamepadButtonMapping("scope", "Scope", "L2", xPercent = 88f, yPercent = 42f, sizeDp = 52f),
                    GamepadButtonMapping("jump", "Jump", "BTN_A", xPercent = 91f, yPercent = 80f, sizeDp = 48f),
                    GamepadButtonMapping("crouch", "Crouch", "BTN_B", xPercent = 78f, yPercent = 84f, sizeDp = 46f),
                    GamepadButtonMapping("reload", "Reload", "BTN_X", xPercent = 75f, yPercent = 68f, sizeDp = 44f),
                    GamepadButtonMapping("gloowall", "Quick Skill", "R1", xPercent = 64f, yPercent = 79f, sizeDp = 46f),
                    GamepadButtonMapping("sprint", "Sprint", "L3", xPercent = 18f, yPercent = 48f, sizeDp = 44f),
                    GamepadButtonMapping("medkit", "Medkit", "DPAD_UP", xPercent = 11f, yPercent = 62f, sizeDp = 42f),
                ),
            ),
            GamepadProfile(
                id = "pubg-mobile",
                name = "PUBG Mobile",
                targetPackage = "com.tencent.ig",
                description = "Preset taktis shooter dengan lean L1/R1, tembak R2, ADS L2, dan kontrol reload/tengkurap.",
                analogDeadzone = 0.12f,
                analogSensitivity = 1.2f,
                mappings = listOf(
                    GamepadButtonMapping("move", "Move Stick", "LEFT_STICK", xPercent = 17f, yPercent = 73f, sizeDp = 88f, isAnalog = true),
                    GamepadButtonMapping("aim", "Look / Aim", "RIGHT_STICK", xPercent = 71f, yPercent = 54f, sizeDp = 84f, isAnalog = true),
                    GamepadButtonMapping("fire", "Fire", "R2", xPercent = 85f, yPercent = 68f, sizeDp = 62f),
                    GamepadButtonMapping("ads", "ADS Scope", "L2", xPercent = 90f, yPercent = 46f, sizeDp = 50f),
                    GamepadButtonMapping("lean_l", "Lean L", "L1", xPercent = 24f, yPercent = 34f, sizeDp = 42f),
                    GamepadButtonMapping("lean_r", "Lean R", "R1", xPercent = 32f, yPercent = 34f, sizeDp = 42f),
                    GamepadButtonMapping("jump", "Jump", "BTN_A", xPercent = 92f, yPercent = 62f, sizeDp = 46f),
                    GamepadButtonMapping("crouch", "Crouch", "BTN_B", xPercent = 86f, yPercent = 84f, sizeDp = 44f),
                    GamepadButtonMapping("prone", "Prone", "BTN_Y", xPercent = 77f, yPercent = 86f, sizeDp = 42f),
                    GamepadButtonMapping("reload", "Reload", "BTN_X", xPercent = 74f, yPercent = 72f, sizeDp = 44f),
                ),
            ),
            GamepadProfile(
                id = "mobile-legends",
                name = "Mobile Legends",
                targetPackage = "com.mobile.legends",
                description = "Konfigurasi MOBA dengan pergerakan analog kiri, basic attack, 3 skill utama, dan recall/battle spell.",
                analogDeadzone = 0.16f,
                analogSensitivity = 1.0f,
                mappings = listOf(
                    GamepadButtonMapping("move", "Hero Move", "LEFT_STICK", xPercent = 18f, yPercent = 74f, sizeDp = 88f, isAnalog = true),
                    GamepadButtonMapping("attack", "Basic Attack", "BTN_A", xPercent = 86f, yPercent = 78f, sizeDp = 62f),
                    GamepadButtonMapping("skill1", "Skill 1", "BTN_X", xPercent = 74f, yPercent = 76f, sizeDp = 48f),
                    GamepadButtonMapping("skill2", "Skill 2", "BTN_Y", xPercent = 79f, yPercent = 59f, sizeDp = 48f),
                    GamepadButtonMapping("ult", "Ultimate", "R1", xPercent = 89f, yPercent = 52f, sizeDp = 52f),
                    GamepadButtonMapping("spell", "Battle Spell", "L2", xPercent = 65f, yPercent = 81f, sizeDp = 44f),
                    GamepadButtonMapping("regen", "Regen", "BTN_B", xPercent = 57f, yPercent = 84f, sizeDp = 42f),
                    GamepadButtonMapping("recall", "Recall", "SELECT", xPercent = 49f, yPercent = 84f, sizeDp = 42f),
                ),
            ),
            GamepadProfile(
                id = "minecraft",
                name = "Minecraft",
                targetPackage = "com.mojang.minecraftpe",
                description = "Kontrol sandbox klasik mirip konsol untuk bergerak, kamera, mine/place, lompat, dan inventaris.",
                glyphLayout = "xbox",
                analogDeadzone = 0.15f,
                analogSensitivity = 1.05f,
                mappings = listOf(
                    GamepadButtonMapping("move", "Move", "LEFT_STICK", xPercent = 17f, yPercent = 73f, sizeDp = 84f, isAnalog = true),
                    GamepadButtonMapping("look", "Camera", "RIGHT_STICK", xPercent = 70f, yPercent = 52f, sizeDp = 80f, isAnalog = true),
                    GamepadButtonMapping("mine", "Break / Hit", "R2", xPercent = 86f, yPercent = 54f, sizeDp = 54f),
                    GamepadButtonMapping("place", "Place / Use", "L2", xPercent = 79f, yPercent = 66f, sizeDp = 52f),
                    GamepadButtonMapping("jump", "Jump", "BTN_A", xPercent = 89f, yPercent = 78f, sizeDp = 48f),
                    GamepadButtonMapping("sneak", "Sneak", "BTN_B", xPercent = 80f, yPercent = 82f, sizeDp = 44f),
                    GamepadButtonMapping("inventory", "Inventory", "BTN_Y", xPercent = 52f, yPercent = 88f, sizeDp = 44f),
                    GamepadButtonMapping("drop", "Drop Item", "BTN_X", xPercent = 62f, yPercent = 88f, sizeDp = 42f),
                ),
            ),
            GamepadProfile(
                id = "emulator-games",
                name = "Emulator Games",
                targetPackage = null,
                description = "Tata letak retro/konsol universal dengan D-Pad, 4 tombol aksi, shoulder L1/R1, Start, dan Select.",
                glyphLayout = "playstation",
                analogDeadzone = 0.15f,
                analogSensitivity = 1.0f,
                mappings = listOf(
                    GamepadButtonMapping("dpad", "D-Pad", "DPAD_UP", xPercent = 16f, yPercent = 68f, sizeDp = 80f),
                    GamepadButtonMapping("btn_a", "Cross / A", "BTN_A", xPercent = 83f, yPercent = 78f, sizeDp = 50f),
                    GamepadButtonMapping("btn_b", "Circle / B", "BTN_B", xPercent = 91f, yPercent = 66f, sizeDp = 50f),
                    GamepadButtonMapping("btn_x", "Square / X", "BTN_X", xPercent = 75f, yPercent = 66f, sizeDp = 50f),
                    GamepadButtonMapping("btn_y", "Triangle / Y", "BTN_Y", xPercent = 83f, yPercent = 54f, sizeDp = 50f),
                    GamepadButtonMapping("l1", "L1", "L1", xPercent = 14f, yPercent = 24f, sizeDp = 46f),
                    GamepadButtonMapping("r1", "R1", "R1", xPercent = 86f, yPercent = 24f, sizeDp = 46f),
                    GamepadButtonMapping("start", "Start", "START", xPercent = 56f, yPercent = 84f, sizeDp = 42f),
                    GamepadButtonMapping("select", "Select", "SELECT", xPercent = 44f, yPercent = 84f, sizeDp = 42f),
                ),
            ),
            GamepadProfile(
                id = "custom",
                name = "Custom Profile",
                targetPackage = null,
                description = "Profil bebas untuk menambah, memindahkan, dan mengatur kombinasi tombol sesuai game Anda.",
                analogDeadzone = 0.15f,
                analogSensitivity = 1.0f,
                mappings = listOf(
                    GamepadButtonMapping("move", "Left Stick", "LEFT_STICK", xPercent = 18f, yPercent = 72f, sizeDp = 84f, isAnalog = true),
                    GamepadButtonMapping("action_a", "Action A", "BTN_A", xPercent = 84f, yPercent = 74f, sizeDp = 52f),
                    GamepadButtonMapping("action_b", "Action B", "BTN_B", xPercent = 74f, yPercent = 62f, sizeDp = 48f),
                ),
            ),
        )
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/gaming/GamepadDeviceManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Official Android InputManager/InputDevice/KeyEvent/MotionEvent controller detector supporting PS4 DualShock 4, PS5 DualSense, Xbox Wireless/Wired, generic Bluetooth/USB OTG gamepads, joysticks, and external keyboard/mouse.',
    content: `package com.nexora.system.gaming

import android.content.Context
import android.hardware.input.InputManager
import android.os.Build
import android.provider.Settings
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * Native Android game controller manager (official Input APIs only).
 *
 * Dynamically guards Android 8–16+ (API 26–36+) capabilities while honoring
 * NEXORA's minSdk 29 baseline. Never injects unauthorized cross-app touches
 * and never uses hidden APIs or root.
 */
class GamepadDeviceManager(
    private val context: Context,
    private val onEventJson: (String) -> Unit,
) : InputManager.InputDeviceListener {

    private val inputManager = context.getSystemService(Context.INPUT_SERVICE) as InputManager
    private var registered = false
    private val pressedKeys = mutableSetOf<String>()

    fun startListening() {
        if (registered) return
        inputManager.registerInputDeviceListener(this, null)
        registered = true
    }

    fun stopListening() {
        if (!registered) return
        runCatching { inputManager.unregisterInputDeviceListener(this) }
        registered = false
    }

    override fun onInputDeviceAdded(deviceId: Int) {
        val device = InputDevice.getDevice(deviceId) ?: return
        if (!isSupportedControllerOrPeripheral(device)) return
        onEventJson(
            JSONObject()
                .put("type", "connected")
                .put("device", deviceToJson(device))
                .toString()
        )
    }

    override fun onInputDeviceRemoved(deviceId: Int) {
        onEventJson(
            JSONObject()
                .put("type", "disconnected")
                .put("deviceId", deviceId)
                .toString()
        )
    }

    override fun onInputDeviceChanged(deviceId: Int) {
        val device = InputDevice.getDevice(deviceId) ?: return
        if (!isSupportedControllerOrPeripheral(device)) return
        onEventJson(
            JSONObject()
                .put("type", "changed")
                .put("device", deviceToJson(device))
                .toString()
        )
    }

    fun handleKeyEvent(event: KeyEvent): Boolean {
        val device = event.device ?: return false
        val isGamepadSrc =
            (event.source and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD ||
                (event.source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK ||
                (event.source and InputDevice.SOURCE_DPAD) == InputDevice.SOURCE_DPAD
        if (!isGamepadSrc) return false

        val buttonId = mapKeyCodeToButtonId(event.keyCode) ?: return false
        val pressed = event.action == KeyEvent.ACTION_DOWN
        if (pressed) pressedKeys.add(buttonId) else pressedKeys.remove(buttonId)

        onEventJson(
            JSONObject()
                .put("type", "button")
                .put("deviceId", device.id)
                .put("deviceName", device.name)
                .put("button", buttonId)
                .put("keyCode", event.keyCode)
                .put("pressed", pressed)
                .put("pressedButtons", JSONArray(pressedKeys.toList()))
                .toString()
        )
        return false
    }

    fun handleGenericMotionEvent(event: MotionEvent): Boolean {
        val isJoystick = (event.source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK
        val isGamepad = (event.source and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
        if (!isJoystick && !isGamepad) return false
        if (event.action != MotionEvent.ACTION_MOVE) return false
        val device = event.device ?: return false

        val lx = event.getAxisValue(MotionEvent.AXIS_X)
        val ly = event.getAxisValue(MotionEvent.AXIS_Y)
        val rx = event.getAxisValue(MotionEvent.AXIS_Z)
        val ry = event.getAxisValue(MotionEvent.AXIS_RZ)
        val lt = event.getAxisValue(MotionEvent.AXIS_LTRIGGER).coerceAtLeast(
            event.getAxisValue(MotionEvent.AXIS_BRAKE)
        )
        val rt = event.getAxisValue(MotionEvent.AXIS_RTRIGGER).coerceAtLeast(
            event.getAxisValue(MotionEvent.AXIS_GAS)
        )
        val hatX = event.getAxisValue(MotionEvent.AXIS_HAT_X)
        val hatY = event.getAxisValue(MotionEvent.AXIS_HAT_Y)

        val magL = sqrt(lx * lx + ly * ly)
        val magR = sqrt(rx * rx + ry * ry)
        if (magL < 0.01f && magR < 0.01f && abs(lt) < 0.01f && abs(rt) < 0.01f && abs(hatX) < 0.01f && abs(hatY) < 0.01f) {
            // Still report zero snap so UI resets stick cleanly
        }

        onEventJson(
            JSONObject()
                .put("type", "motion")
                .put("deviceId", device.id)
                .put("deviceName", device.name)
                .put("leftX", lx.toDouble())
                .put("leftY", ly.toDouble())
                .put("rightX", rx.toDouble())
                .put("rightY", ry.toDouble())
                .put("leftTrigger", lt.toDouble())
                .put("rightTrigger", rt.toDouble())
                .put("hatX", hatX.toDouble())
                .put("hatY", hatY.toDouble())
                .toString()
        )
        return false
    }

    fun getConnectedDevicesJson(): String {
        val arr = JSONArray()
        for (id in InputDevice.getDeviceIds()) {
            val device = InputDevice.getDevice(id) ?: continue
            if (!isSupportedControllerOrPeripheral(device)) continue
            arr.put(deviceToJson(device))
        }
        return arr.toString()
    }

    fun getCapabilitiesJson(): String {
        val sdk = Build.VERSION.SDK_INT
        return JSONObject()
            .put("runtime", "android_native")
            .put("apiLevel", sdk)
            .put("supportsInputDeviceApi", true)
            .put("supportsBatteryStateApi", sdk >= Build.VERSION_CODES.S)
            .put("supportsRumbleManagerApi", sdk >= Build.VERSION_CODES.S)
            .put("supportsOverlayPermission", true)
            .put("canDrawOverlays", Settings.canDrawOverlays(context))
            .put("crossAppTouchInjectionSupported", false)
            .put("androidCompatibilityRange", "API 26–36+ (NEXORA build baseline minSdk 29)")
            .put(
                "limitationNotice",
                "Android membatasi injeksi sentuhan lintas aplikasi tanpa akses sistem khusus/root/ADB. Overlay tombol virtual hanya menampilkan panduan visual dan indikator tombol hardware langsung."
            )
            .toString()
    }

    private fun isSupportedControllerOrPeripheral(device: InputDevice): Boolean {
        val s = device.sources
        val isGamepad = (s and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
        val isJoystick = (s and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK
        val isDpad = (s and InputDevice.SOURCE_DPAD) == InputDevice.SOURCE_DPAD
        val isExternalMouse = device.isExternal && (s and InputDevice.SOURCE_MOUSE) == InputDevice.SOURCE_MOUSE
        val isExternalKeyboard = device.isExternal &&
            (s and InputDevice.SOURCE_KEYBOARD) == InputDevice.SOURCE_KEYBOARD &&
            device.keyboardType == InputDevice.KEYBOARD_TYPE_ALPHABETIC
        return isGamepad || isJoystick || isDpad || isExternalMouse || isExternalKeyboard
    }

    private fun deviceToJson(device: InputDevice): JSONObject {
        val vid = device.vendorId
        val pid = device.productId
        val model = classifyController(vid, pid, device.name.orEmpty(), device.sources)
        val batteryPct: Int? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runCatching {
                val b = device.batteryState
                if (b.isPresent && b.capacity >= 0f) (b.capacity * 100f).toInt().coerceIn(0, 100) else null
            }.getOrNull()
        } else {
            null
        }
        val connectionType = when {
            device.descriptor.contains("usb", ignoreCase = true) -> "USB / OTG"
            device.isExternal -> "Bluetooth / External"
            else -> "Internal"
        }
        return JSONObject()
            .put("id", device.id)
            .put("descriptor", device.descriptor)
            .put("name", device.name ?: "Android Controller")
            .put("vendorId", vid)
            .put("productId", pid)
            .put("modelFamily", model.first)
            .put("glyphLayout", model.second)
            .put("connectionType", connectionType)
            .put("batteryPercent", batteryPct ?: JSONObject.NULL)
            .put("connected", true)
    }

    private fun classifyController(vid: Int, pid: Int, name: String, sources: Int): Pair<String, String> {
        val lower = name.lowercase()
        if (vid == 0x054C) {
            return if (pid == 0x0CE6 || pid == 0x0DF2 || lower.contains("dualsense")) {
                "PlayStation DualSense (PS5)" to "playstation"
            } else {
                "PlayStation DualShock 4 (PS4)" to "playstation"
            }
        }
        if (vid == 0x045E) {
            return if (lower.contains("wireless") || lower.contains("bluetooth")) {
                "Xbox Wireless Controller" to "xbox"
            } else {
                "Xbox Wired Controller" to "xbox"
            }
        }
        if (lower.contains("dualsense") || lower.contains("ps5")) return "PlayStation DualSense (PS5)" to "playstation"
        if (lower.contains("dualshock") || lower.contains("ps4") || lower.contains("wireless controller")) {
            return "PlayStation DualShock 4 (PS4)" to "playstation"
        }
        if (lower.contains("xbox")) return "Xbox Controller" to "xbox"
        if ((sources and InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD) {
            return "Generic Gamepad" to "xbox"
        }
        if ((sources and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK) {
            return "Android Joystick" to "xbox"
        }
        if ((sources and InputDevice.SOURCE_MOUSE) == InputDevice.SOURCE_MOUSE) {
            return "External Mouse" to "xbox"
        }
        return "External Keyboard" to "xbox"
    }

    private fun mapKeyCodeToButtonId(keyCode: Int): String? = when (keyCode) {
        KeyEvent.KEYCODE_BUTTON_A -> "BTN_A"
        KeyEvent.KEYCODE_BUTTON_B -> "BTN_B"
        KeyEvent.KEYCODE_BUTTON_X -> "BTN_X"
        KeyEvent.KEYCODE_BUTTON_Y -> "BTN_Y"
        KeyEvent.KEYCODE_BUTTON_L1 -> "L1"
        KeyEvent.KEYCODE_BUTTON_R1 -> "R1"
        KeyEvent.KEYCODE_BUTTON_L2 -> "L2"
        KeyEvent.KEYCODE_BUTTON_R2 -> "R2"
        KeyEvent.KEYCODE_BUTTON_THUMBL -> "L3"
        KeyEvent.KEYCODE_BUTTON_THUMBR -> "R3"
        KeyEvent.KEYCODE_BUTTON_START -> "START"
        KeyEvent.KEYCODE_BUTTON_SELECT -> "SELECT"
        KeyEvent.KEYCODE_BUTTON_MODE -> "HOME"
        KeyEvent.KEYCODE_DPAD_UP -> "DPAD_UP"
        KeyEvent.KEYCODE_DPAD_DOWN -> "DPAD_DOWN"
        KeyEvent.KEYCODE_DPAD_LEFT -> "DPAD_LEFT"
        KeyEvent.KEYCODE_DPAD_RIGHT -> "DPAD_RIGHT"
        else -> null
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/gaming/GamepadOverlayService.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Optional transparent TYPE_APPLICATION_OVERLAY mapping indicator layer activated only after explicit user consent and Settings.canDrawOverlays permission.',
    content: `package com.nexora.desktop.gaming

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
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import com.nexora.system.gaming.GamepadProfileStore
import com.nexora.system.logging.NexoraLogger

/**
 * Displays a non-blocking, transparent mapping guide overlay when explicitly started by the user.
 * Uses FLAG_NOT_TOUCHABLE | FLAG_NOT_FOCUSABLE so normal screen taps pass straight through to games.
 */
class GamepadOverlayService : Service() {

    private var windowManager: WindowManager? = null
    private var rootOverlay: FrameLayout? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Settings.canDrawOverlays(this)) {
            NexoraLogger.warn("GamepadOverlay", "Izin SYSTEM_ALERT_WINDOW belum diberikan.")
            stopSelf()
            return START_NOT_STICKY
        }
        val profileId = intent?.getStringExtra(EXTRA_PROFILE_ID).orEmpty().ifBlank { "free-fire" }
        renderOverlay(profileId)
        isRunning = true
        return START_NOT_STICKY
    }

    private fun renderOverlay(profileId: String) {
        removeOverlay()
        val wm = getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: return
        windowManager = wm
        val store = GamepadProfileStore(this)
        val profile = store.getProfile(profileId) ?: store.getAllProfiles().firstOrNull() ?: return

        val metrics = resources.displayMetrics
        val screenW = metrics.widthPixels
        val screenH = metrics.heightPixels

        val container = FrameLayout(this)
        for (mapping in profile.mappings) {
            val sizePx = TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                mapping.sizeDp,
                metrics
            ).toInt()
            val badge = TextView(this).apply {
                text = mapping.inputKey.replace("BTN_", "")
                textSize = 9f
                setTextColor(Color.WHITE)
                gravity = Gravity.CENTER
                alpha = mapping.opacity.coerceIn(0.2f, 0.95f)
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Color.parseColor("#88DC2626"))
                    setStroke(2, Color.parseColor("#CCFCA5A5"))
                }
            }
            val lp = FrameLayout.LayoutParams(sizePx, sizePx).apply {
                leftMargin = ((mapping.xPercent / 100f) * screenW - sizePx / 2f).toInt().coerceAtLeast(0)
                topMargin = ((mapping.yPercent / 100f) * screenH - sizePx / 2f).toInt().coerceAtLeast(0)
            }
            container.addView(badge, lp)
        }

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        )

        runCatching {
            wm.addView(container, params)
            rootOverlay = container
        }.onFailure { err ->
            NexoraLogger.error("GamepadOverlay", "Gagal menampilkan overlay mapping", err)
            stopSelf()
        }
    }

    private fun removeOverlay() {
        val view: View? = rootOverlay
        if (view != null) {
            runCatching { windowManager?.removeView(view) }
            rootOverlay = null
        }
    }

    override fun onDestroy() {
        removeOverlay()
        isRunning = false
        super.onDestroy()
    }

    companion object {
        private const val EXTRA_PROFILE_ID = "profile_id"
        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context, profileId: String): Boolean {
            if (!Settings.canDrawOverlays(context)) return false
            val intent = Intent(context, GamepadOverlayService::class.java).apply {
                putExtra(EXTRA_PROFILE_ID, profileId)
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }

        fun stop(context: Context): Boolean {
            return runCatching {
                context.stopService(Intent(context, GamepadOverlayService::class.java))
                isRunning = false
                true
            }.getOrDefault(false)
        }
    }
}
`,
  },
];
