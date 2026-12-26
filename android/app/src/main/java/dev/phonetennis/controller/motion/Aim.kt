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
    const val RECENTER_YAW_DEG = 20.0
    const val RECENTER_FRACTION = 0.1
    const val SEND_CLAMP_DEG = 90.0
    const val GAP_MS = 200.0
    /** The contact face is averaged over samples within this many ms of the peak. */
    const val CONTACT_WINDOW_MS = 20.0
    /** Logging-only signals need at least this horizontal fraction to have a heading. */
    const val LOG_MIN_HORIZONTAL = 0.3
    /** After a sensor restart in a match, forward comes from the mean face of this many forehands. */
    const val ANCHOR_SWINGS = 3
    /** Those forehands must agree: mean resultant length of their face directions at least this. */
    const val ANCHOR_AGREEMENT = 0.7
}

/** World heading, clockwise from world +Y seen from above; larger is further right. */
fun headingDeg(v: Vec3): Double = Math.toDegrees(atan2(v.x, v.y))

/** Heading of v, or null when it goes so steeply up or down that it has none. Nobody has to have set a forward. */
fun levelHeading(v: Vec3): Double? {
    val len = v.length()
    if (!(len > 0.0) || sqrt(v.x * v.x + v.y * v.y) / len < AimConfig.LOG_MIN_HORIZONTAL) return null
    return headingDeg(v).finiteOrNull()
}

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
class AimTracker(forwardDeg: Double?, anchoredAt: Double? = null) {
    var forwardDeg: Double? = forwardDeg
        private set
    var anchored = forwardDeg != null && anchoredAt != null
    /**
     * Forward came from a still, upright hold (setup or the waiting screen), not from forehands. The
     * two can differ by tens of degrees, so swing directions are measured only from a held forward.
     */
    private var held = anchored
        private set
    private var lastT: Double? = anchoredAt
    private var stillSince: Double? = null
    private var lastNudge = Double.NEGATIVE_INFINITY

    private val swingFaces = ArrayList<Vec3>()

    /**
     * Re-centres forward while the phone is still and upright. A still hold may also set forward
     * when unanchored, but only where [allowStillAnchor] says the player faces the TV (the waiting
     * screen); in a match forward is learnt from forehands instead, see [learnSwing].
     */
    fun observe(s: MotionSample, allowStillAnchor: Boolean = true) {
        val prev = lastT
        if (prev == null || s.t - prev > AimConfig.GAP_MS) {
            anchored = false
            held = false
            stillSince = null
            lastNudge = Double.NEGATIVE_INFINITY
            swingFaces.clear()
        }
        lastT = s.t
        val rot = s.rot
        if (Vec3(s.b, s.g, s.a).length() >= AimConfig.STILL_DPS || rot == null) {
            stillSince = s.t
            return
        }
        val since = stillSince ?: s.t.also { stillSince = it }
        if (s.t - since < AimConfig.STILL_MS || s.t - lastNudge < AimConfig.STILL_MS) return
        val screen = rot.rotate(Vec3(0.0, 0.0, 1.0))
        if (sqrt(screen.x * screen.x + screen.y * screen.y) < UPRIGHT_HORIZONTAL) return
        val fwd = forwardDeg
        if (!anchored || fwd == null) {
            if (!allowStillAnchor) return
            forwardDeg = headingDeg(Vec3(screen.x, screen.y, 0.0))
            anchored = true
            held = true
            lastNudge = s.t
            return
        }
        val y = faceYaw(rot, fwd) ?: return
        if (abs(y) > AimConfig.RECENTER_YAW_DEG) return
        forwardDeg = wrapDeg(fwd + AimConfig.RECENTER_FRACTION * y)
        lastNudge = s.t
    }

    /** While unanchored, sets forward from the mean screen direction of the first forehands. */
    fun learnSwing(contact: Quat?, forehand: Boolean) {
        if (anchored || !forehand || contact == null) return
        val z = contact.rotate(Vec3(0.0, 0.0, 1.0))
        val h = sqrt(z.x * z.x + z.y * z.y)
        if (h < AimConfig.MIN_HORIZONTAL) return
        swingFaces.add(Vec3(z.x / h, z.y / h, 0.0))
        if (swingFaces.size < AimConfig.ANCHOR_SWINGS) return
        val sum = Vec3(swingFaces.sumOf { it.x }, swingFaces.sumOf { it.y }, 0.0)
        val agree = sum.length() / swingFaces.size
        swingFaces.clear()
        if (agree < AimConfig.ANCHOR_AGREEMENT) return
        forwardDeg = headingDeg(sum)
        anchored = true
    }

    /**
     * Heading of v relative to forward, for logging: null unless anchored and v is at least
     * LOG_MIN_HORIZONTAL horizontal (as a fraction of its length).
     */
    /** Heading of v relative to a forward set by a still hold (see [held]); null otherwise. */
    fun pointHeading(v: Vec3): Double? = if (held) relHeading(v) else null

    fun relHeading(v: Vec3): Double? {
        if (!anchored) return null
        val fwd = forwardDeg ?: return null
        val len = v.length()
        if (len == 0.0 || sqrt(v.x * v.x + v.y * v.y) / len < AimConfig.LOG_MIN_HORIZONTAL) return null
        return wrapDeg(headingDeg(v) - fwd)
    }

    /** Like [faceYaw] (the face pointing more forward) without its 75 degree and 0.5 limits; logging only. */
    fun faceHeadingRaw(q: Quat): Double? {
        val fwd = forwardDeg ?: return null
        val f = Math.toRadians(fwd)
        val front = q.rotate(Vec3(0.0, 0.0, 1.0))
        val back = q.rotate(Vec3(0.0, 0.0, -1.0))
        val face = if (front.x * sin(f) + front.y * cos(f) >= back.x * sin(f) + back.y * cos(f)) front else back
        return relHeading(face)
    }

    /** One-line diagnostics of a contact orientation for the debug log. */
    fun describe(contact: Quat?): String {
        val state = "anchored=$anchored fwd=${fmt(forwardDeg)}"
        val z = screenNormal(contact) ?: return "$state contact=none"
        return "$state zHeading=${fmt(z.heading)} zHoriz=${fmt(z.horizontal)}"
    }

    /** Heading (absolute) and horizontal length of the screen normal at contact; null without a contact. */
    class ScreenNormal(val heading: Double, val horizontal: Double)

    fun screenNormal(contact: Quat?): ScreenNormal? {
        val z = contact?.rotate(Vec3(0.0, 0.0, 1.0)) ?: return null
        return ScreenNormal(headingDeg(z), sqrt(z.x * z.x + z.y * z.y))
    }

    fun aimAt(contact: Quat?): Double? {
        if (!anchored) return null
        val fwd = forwardDeg ?: return null
        val q = contact ?: return null
        return faceYaw(q, fwd)?.coerceIn(-AimConfig.SEND_CLAMP_DEG, AimConfig.SEND_CLAMP_DEG)
    }
}

private fun fmt(d: Double?): String = if (d == null) "none" else "%.1f".format(java.util.Locale.ROOT, d)

/** Screen within RECENTER_TILT_DEG of upright: its normal's horizontal part at least this long. */
private val UPRIGHT_HORIZONTAL = cos(Math.toRadians(AimConfig.RECENTER_TILT_DEG))

/**
 * The phone is still and its screen is roughly upright (facing horizontally), from the rotation
 * vector when there is one, else from gravity. Gates the calibration hold.
 */
fun steadyUpright(s: MotionSample): Boolean {
    if (Vec3(s.b, s.g, s.a).length() >= AimConfig.STILL_DPS) return false
    val rot = s.rot
    if (rot != null) {
        val z = rot.rotate(Vec3(0.0, 0.0, 1.0))
        return sqrt(z.x * z.x + z.y * z.y) >= UPRIGHT_HORIZONTAL
    }
    val g = s.grav.length()
    return g > 0 && abs(s.grav.z) / g <= sin(Math.toRadians(AimConfig.RECENTER_TILT_DEG))
}
