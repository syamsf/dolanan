package dev.phonetennis.controller.motion

import kotlin.math.cos
import kotlin.math.sin

/** Phone held upright-ish: gravity split between y and z; pose(45) is the neutral grip. */
fun pose(deg: Double): Vec3 {
    val r = deg * Math.PI / 180
    return Vec3(0.0, 9.81 * cos(r), 9.81 * sin(r))
}

val UP = pose(45.0)
val FORE = Vec3(1.0, 0.0, 0.0)
val BACK = Vec3(-1.0, 0.0, 0.0)
val CAL = Calibration(neutralGrav = UP, foreAxis = FORE)

fun mk(t: Double, axis: Vec3, mag: Double, grav: Vec3) =
    MotionSample(t = t, a = axis.z * mag, b = axis.x * mag, g = axis.y * mag, grav = grav)

/** 100 Hz samples: idle lead-in, a triangle of durationMs peaking mid-way, then idle tail. */
fun trace(
    peakDps: Double, axis: Vec3, durationMs: Int, grav: Vec3, t0: Int = 0, lead: Int = 300,
): List<MotionSample> {
    val out = ArrayList<MotionSample>()
    var t = t0
    while (t < t0 + lead) { out.add(mk(t.toDouble(), axis, 0.0, grav)); t += 10 }
    val s = t0 + lead
    var dt = 0
    while (dt <= durationMs) {
        val f = dt.toDouble() / durationMs
        out.add(mk((s + dt).toDouble(), axis, peakDps * (if (f <= 0.5) f * 2 else (1 - f) * 2), grav))
        dt += 10
    }
    t = s + durationMs + 10
    while (t < s + durationMs + 100) { out.add(mk(t.toDouble(), axis, 0.0, grav)); t += 10 }
    return out
}

/** Screen facing the TV (world +Y), turned right by yawRightDeg and tilted screen-up by tiltUpDeg. */
fun facing(yawRightDeg: Double, tiltUpDeg: Double = 0.0): Quat =
    Quat.axisAngle(Vec3(0.0, 0.0, 1.0), -yawRightDeg) *
        Quat.axisAngle(Vec3(1.0, 0.0, 0.0), tiltUpDeg - 90.0) *
        Quat.axisAngle(Vec3(0.0, 0.0, 1.0), 180.0)
