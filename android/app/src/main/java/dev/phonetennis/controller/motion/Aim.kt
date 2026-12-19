package dev.phonetennis.controller.motion

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

object AimConfig {
    const val MIN_HORIZONTAL = 0.5
    const val MAX_YAW_DEG = 75.0
    const val STILL_DPS = 30.0
    const val STILL_MS = 500.0
    const val RECENTER_TILT_DEG = 30.0
    const val RECENTER_YAW_DEG = 40.0
    const val RECENTER_FRACTION = 0.5
    const val SEND_CLAMP_DEG = 90.0
    const val GAP_MS = 200.0
}

/** World heading, clockwise from world +Y seen from above; larger is further right. */
fun headingDeg(v: Vec3): Double = Math.toDegrees(atan2(v.x, v.y))

/** Maps to (-180, 180]. */
fun wrapDeg(d: Double): Double {
    var r = d % 360.0
    if (r > 180.0) r -= 360.0
    if (r <= -180.0) r += 360.0
    return r
}

/** Yaw of the racket face (the screen or back, whichever faces the court) relative to forward; null if unusable. */
fun faceYaw(q: Quat, forwardDeg: Double): Double? {
    val f = Math.toRadians(forwardDeg)
    val fx = sin(f)
    val fy = cos(f)
    val front = q.rotate(Vec3(0.0, 0.0, 1.0))
    val back = q.rotate(Vec3(0.0, 0.0, -1.0))
    val face = if (front.x * fx + front.y * fy >= back.x * fx + back.y * fy) front else back
    if (sqrt(face.x * face.x + face.y * face.y) < AimConfig.MIN_HORIZONTAL) return null
    val yaw = wrapDeg(headingDeg(face) - forwardDeg)
    return if (abs(yaw) > AimConfig.MAX_YAW_DEG) null else yaw
}

/** Heading of the screen averaged over the calibration hold; null when it is too flat to tell. */
fun forwardFromHold(qs: List<Quat>): Double? {
    if (qs.isEmpty()) return null
    var sx = 0.0
    var sy = 0.0
    for (q in qs) {
        val v = q.rotate(Vec3(0.0, 0.0, 1.0))
        sx += v.x
        sy += v.y
    }
    val avg = Vec3(sx / qs.size, sy / qs.size, 0.0)
    if (avg.length() < AimConfig.MIN_HORIZONTAL) return null
    return headingDeg(avg)
}

/**
 * Holds the forward heading and nudges it toward the racket face while the phone rests in the neutral grip.
 * The heading lives in the rotation vector's world frame, whose yaw reference can change whenever the sensor
 * restarts, so it is trusted only while anchored: [anchoredAt] is the phone time of the last sample of the
 * sensor activation in which it was measured. A gap in samples drops the anchor; the first still upright
 * hold then measures forward afresh.
 */
class AimTracker(forwardDeg: Double?, private val neutralGrav: Vec3, anchoredAt: Double? = null) {
    var forwardDeg: Double? = forwardDeg
        private set
    private var anchored = forwardDeg != null && anchoredAt != null
    private var lastT: Double? = anchoredAt
    private var stillSince: Double? = null
    private var lastNudge = Double.NEGATIVE_INFINITY

    fun observe(s: MotionSample) {
        val prev = lastT
        if (prev == null || s.t - prev > AimConfig.GAP_MS) {
            anchored = false
            stillSince = null
            lastNudge = Double.NEGATIVE_INFINITY
        }
        lastT = s.t
        val rot = s.rot
        if (Vec3(s.b, s.g, s.a).length() >= AimConfig.STILL_DPS || rot == null) {
            stillSince = s.t
            return
        }
        val since = stillSince ?: s.t.also { stillSince = it }
        if (s.t - since < AimConfig.STILL_MS || s.t - lastNudge < AimConfig.STILL_MS) return
        if (angleBetween(s.grav, neutralGrav) > AimConfig.RECENTER_TILT_DEG) return
        val fwd = forwardDeg
        if (!anchored || fwd == null) {
            val screen = rot.rotate(Vec3(0.0, 0.0, 1.0))
            if (sqrt(screen.x * screen.x + screen.y * screen.y) < AimConfig.MIN_HORIZONTAL) return
            forwardDeg = headingDeg(Vec3(screen.x, screen.y, 0.0))
            anchored = true
            lastNudge = s.t
            return
        }
        val y = faceYaw(rot, fwd) ?: return
        if (abs(y) > AimConfig.RECENTER_YAW_DEG) return
        forwardDeg = wrapDeg(fwd + AimConfig.RECENTER_FRACTION * y)
        lastNudge = s.t
    }

    fun aimAt(contact: Quat?): Double? {
        if (!anchored) return null
        val fwd = forwardDeg ?: return null
        val q = contact ?: return null
        return faceYaw(q, fwd)?.coerceIn(-AimConfig.SEND_CLAMP_DEG, AimConfig.SEND_CLAMP_DEG)
    }
}
