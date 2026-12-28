package dev.phonetennis.controller.prefs

import android.content.Context
import dev.phonetennis.controller.motion.Calibration
import dev.phonetennis.controller.motion.Vec3
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import dev.phonetennis.controller.ui.speaksIndonesian
import java.util.Locale
import java.util.UUID

/** Calibration as a flat JSON array: neutral x,y,z, forehand axis x,y,z, then optional forward heading. */
fun encodeCalibration(c: Calibration): String = JsonArray(
    listOf(c.neutralGrav.x, c.neutralGrav.y, c.neutralGrav.z, c.foreAxis.x, c.foreAxis.y, c.foreAxis.z)
        .plus(listOfNotNull(c.forwardDeg))
        .map { JsonPrimitive(it) },
).toString()

fun decodeCalibration(s: String?): Calibration? {
    if (s == null) return null
    val arr = try { Json.parseToJsonElement(s) as? JsonArray } catch (_: Exception) { null } ?: return null
    if (arr.size != 6 && arr.size != 7) return null
    val v = arr.map { (it as? JsonPrimitive)?.takeIf { p -> !p.isString }?.doubleOrNull ?: return null }
    if (v.any { !it.isFinite() }) return null
    return Calibration(Vec3(v[0], v[1], v[2]), Vec3(v[3], v[4], v[5]), v.getOrNull(6))
}

class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("phone_tennis", Context.MODE_PRIVATE)

    val clientId: String
        get() = sp.getString("clientId", null) ?: UUID.randomUUID().toString().also {
            sp.edit().putString("clientId", it).apply()
        }

    var name: String
        get() = sp.getString("name", "") ?: ""
        set(v) = sp.edit().putString("name", v).apply()

    var lastAddress: String
        get() = sp.getString("lastAddress", "") ?: ""
        set(v) = sp.edit().putString("lastAddress", v).apply()

    var leftHanded: Boolean
        get() = sp.getBoolean("leftHanded", false)
        set(v) = sp.edit().putBoolean("leftHanded", v).apply()

    /** The language at the table; at first that of the phone. */
    var indonesian: Boolean
        get() = sp.getBoolean("indonesian", speaksIndonesian(Locale.getDefault().language))
        set(v) = sp.edit().putBoolean("indonesian", v).apply()

    /** At the table a finger does every movement. */
    var touchOnly: Boolean
        get() = sp.getBoolean("touchOnly", false)
        set(v) = sp.edit().putBoolean("touchOnly", v).apply()

    var calibration: Calibration?
        get() = decodeCalibration(sp.getString("calibration", null))
        set(v) = sp.edit().apply {
            if (v == null) remove("calibration") else putString("calibration", encodeCalibration(v))
        }.apply()
}
