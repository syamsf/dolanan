package dev.phonetennis.controller.motion

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.hypot

data class Calibration(val neutralGrav: Vec3, val foreAxis: Vec3, val forwardDeg: Double? = null)

data class DetectedSwing(
    val t: Double, val power: Double, val side: String, val shot: String,
    val contact: Quat? = null,
    /** Peak rotation rate in deg/s (diagnostics). */
    val peakDps: Double = 0.0,
    /** Screen tilt at swing start vs the calibration hold, degrees, up positive (diagnostics). */
    val tiltDeg: Double = 0.0,
    /** Screen elevation at swing start: degrees the screen faces above the horizon (diagnostics). */
    val elevDeg: Double = 0.0,
    /** Racket face elevation at contact, degrees above the horizon; null without a rotation vector. */
    val faceElevDeg: Double? = null,
    /** Degrees the phone's top points above the horizon at contact (up on an overhead, down underhand); null without a rotation vector. */
    val tipDeg: Double? = null,
    /**
     * World-frame direction the phone's top travels at contact (omega_world x tip_world, rad/s, averaged
     * within CONTACT_WINDOW_MS of the peak); null without a rotation vector. Logged only.
     */
    val travel: Vec3? = null,
    /** Last orientation the detector integrated for this swing (right after contact); seeds the follow-through tracker. */
    val trackEnd: Quat? = null,
    /** Phone time of [trackEnd]. */
    val trackEndT: Double = 0.0,
) {
    /**
     * How steeply the phone's top travels up (+) or down (−) at contact, degrees, from [travel]:
     * what tells a slice (down) from topspin or a lob (up). Null without a rotation vector.
     */
    val riseDeg: Double? get() = travel?.let { v -> Math.toDegrees(atan2(v.z, hypot(v.x, v.y))) }
}

object SwingConfig {
    const val START_DPS = 400.0
    const val FULL_DPS = 1000.0
    const val REFRACTORY_MS = 350.0
    /** Face tilt at contact that reads lob (up) or slice (down). Plain swings in calibration often tilted 25–55°, so only a clear tilt counts. */
    const val TILT_DEG = 60.0
    const val TOPSPIN_POWER = 0.75
    const val PRE_MS = 150.0
    const val TIMEOUT_MS = 1000.0
    /**
     * A swing turning the opposite way within this long of the last one is the arm coming back,
     * unless it is stronger and within WINDUP_MS: then it is the real swing after a wind-up.
     */
    const val RETURN_MS = 1200.0
    /** How soon after a wind-up the real swing peaks. Matches WINDUP_MS on the laptop. */
    const val WINDUP_MS = 600.0
}

/** Rotation vector in the detector's (b, g, a) space. */
private fun rotVec(s: MotionSample) = Vec3(s.b, s.g, s.a)

private fun avgGrav(samples: List<MotionSample>): Vec3 {
    var x = 0.0; var y = 0.0; var z = 0.0
    for (s in samples) { x += s.grav.x; y += s.grav.y; z += s.grav.z }
    val n = samples.size
    return Vec3(x / n, y / n, z / n)
}

/** Signed tilt in degrees of gPre relative to neutral; positive = screen facing more up. */
internal fun signedTilt(gPre: Vec3, neutral: Vec3): Double {
    val lp = gPre.length()
    val ln = neutral.length()
    if (lp == 0.0 || ln == 0.0) return 0.0
    val dz = gPre.z / lp - neutral.z / ln
    if (dz == 0.0) return 0.0
    val cos = ((gPre dot neutral) / (lp * ln)).coerceIn(-1.0, 1.0)
    val deg = Math.toDegrees(acos(cos))
    return if (dz > 0) deg else -deg
}

/** Degrees the racket face points above the horizon: the screen on a forehand, the back on a backhand. */
internal fun faceElevation(contact: Quat, side: String): Double {
    val face = contact.rotate(Vec3(0.0, 0.0, if (side == "fore") 1.0 else -1.0))
    return Math.toDegrees(asin(face.z.coerceIn(-1.0, 1.0)))
}

/** Degrees the phone's top (device +Y) points above the horizon. */
internal fun tipElevation(contact: Quat): Double {
    val top = contact.rotate(Vec3(0.0, 1.0, 0.0))
    return Math.toDegrees(asin(top.z.coerceIn(-1.0, 1.0)))
}

/** One integrated orientation with the gyro rate (deg/s, device x/y/z) of the sample it came from. */
private class TrackPoint(val t: Double, val q: Quat, val omega: Vec3)

/** Mean of omega_world x tip_world (rad/s) over the track points; null if empty. */
private fun averageTravel(points: List<TrackPoint>): Vec3? {
    if (points.isEmpty()) return null
    var x = 0.0; var y = 0.0; var z = 0.0
    for (p in points) {
        val w = p.q.rotate(Vec3(Math.toRadians(p.omega.x), Math.toRadians(p.omega.y), Math.toRadians(p.omega.z)))
        val tip = p.q.rotate(Vec3(0.0, 1.0, 0.0))
        x += w.y * tip.z - w.z * tip.y
        y += w.z * tip.x - w.x * tip.z
        z += w.x * tip.y - w.y * tip.x
    }
    val n = points.size
    return Vec3(x / n, y / n, z / n)
}

class SwingDetector(private val cal: Calibration) {
    /** True while a swing is being tracked (its peak not yet followed by the drop that ends it). */
    val inSwing: Boolean get() = active != null

    private class Active(
        val startT: Double,
        val startGrav: Vec3,
        var peak: Double,
        var peakSample: MotionSample,
        var q: Quat?,
        var lastT: Double,
        var contact: Quat?,
    ) {
        /** Integrated orientation at each sample, for averaging around the peak. */
        val track = ArrayList<TrackPoint>()
    }

    /** Advances the integrated orientation through s; no-op without a seed. */
    private fun advance(a: Active, s: MotionSample) {
        val q = a.q
        if (q != null) a.q = integrateGyro(q, s, s.t - a.lastT)
        a.lastT = s.t
        a.q?.let { a.track.add(TrackPoint(s.t, it, rotVec(s))) }
    }

    private val history = ArrayDeque<MotionSample>()
    private var active: Active? = null
    private var blockedUntil = Double.NEGATIVE_INFINITY
    private var lastAxis: Vec3? = null
    private var lastPeakT = Double.NEGATIVE_INFINITY
    private var lastPeakDps = 0.0
    private var suppressedUntil = Double.NEGATIVE_INFINITY

    // After a timeout or suppression, the rotation must fall below startDps before a new swing can begin.
    private var needRelease = false

    /** Drops any swing in progress and ignores swings that start before tMs. */
    fun suppressUntil(tMs: Double) {
        suppressedUntil = maxOf(suppressedUntil, tMs)
        active = null
        needRelease = true
    }

    /**
     * True when this sample turns the opposite way to the last swing. The refractory only guards
     * against counting one swing twice, so an opposite turn may start inside it: it is either the
     * arm coming back (weaker, dropped in finish) or the real swing after a wind-up.
     */
    private fun turnsBack(s: MotionSample): Boolean {
        val prev = lastAxis ?: return false
        return (rotVec(s) dot prev) < 0
    }

    fun push(s: MotionSample): DetectedSwing? {
        val mag = rotVec(s).length()
        var out: DetectedSwing? = null

        if (s.t < suppressedUntil) {
            active = null
            needRelease = mag >= SwingConfig.START_DPS
        } else {
            if (needRelease && mag < SwingConfig.START_DPS) needRelease = false
            val a = active
            if (a != null) {
                advance(a, s)
                if (mag > a.peak) {
                    a.peak = mag
                    a.peakSample = s
                    a.contact = a.q
                }
                if (mag < 0.6 * a.peak) {
                    out = finish(a)
                    active = null
                } else if (s.t - a.startT >= SwingConfig.TIMEOUT_MS) {
                    out = finish(a)
                    active = null
                    needRelease = true
                }
            } else if (mag >= SwingConfig.START_DPS && !needRelease && (s.t >= blockedUntil || turnsBack(s))) {
                val pre = history.filter { it.t >= s.t - SwingConfig.PRE_MS && it.t < s.t }
                val na = Active(s.t, avgGrav(pre.ifEmpty { listOf(s) }), mag, s, null, s.t, null)
                val window = pre + s
                val seed = window.indexOfFirst { it.rot != null }
                if (seed >= 0) {
                    na.q = window[seed].rot
                    na.lastT = window[seed].t
                    na.track.add(TrackPoint(na.lastT, na.q!!, rotVec(window[seed])))
                    for (i in seed + 1 until window.size) advance(na, window[i])
                    na.contact = na.q
                }
                active = na
            }
        }

        history.addLast(s)
        val cutoff = s.t - SwingConfig.PRE_MS
        while (history.isNotEmpty() && history.first().t < cutoff) history.removeFirst()
        return out
    }

    private fun finish(a: Active): DetectedSwing? {
        val power = ((a.peak - SwingConfig.START_DPS) / (SwingConfig.FULL_DPS - SwingConfig.START_DPS)).coerceIn(0.0, 1.0)
        val side = if ((rotVec(a.peakSample) dot cal.foreAxis) > 0) "fore" else "back"
        val tilt = signedTilt(a.startGrav, cal.neutralGrav)
        val peakT = a.peakSample.t
        val nearPoints = a.track.filter { abs(it.t - peakT) <= AimConfig.CONTACT_WINDOW_MS }
        val contact = averageQuat(nearPoints.map { it.q }) ?: a.contact
        // With a rotation vector, the face's tilt at contact picks lob/slice; otherwise the screen
        // tilt at swing start relative to the calibration hold, as before.
        val faceElev = contact?.let { faceElevation(it, side) }
        val lift = faceElev ?: tilt
        val shot = when {
            lift >= SwingConfig.TILT_DEG -> "lob"
            lift <= -SwingConfig.TILT_DEG -> "slice"
            power >= SwingConfig.TOPSPIN_POWER -> "topspin"
            else -> "flat"
        }
        blockedUntil = a.peakSample.t + SwingConfig.REFRACTORY_MS
        val axis = rotVec(a.peakSample)
        val prev = lastAxis
        val gap = a.peakSample.t - lastPeakT
        val afterWindUp = a.peak > lastPeakDps && gap <= SwingConfig.WINDUP_MS
        if (prev != null && gap < SwingConfig.RETURN_MS && (axis dot prev) < 0 && !afterWindUp) return null
        lastAxis = axis
        lastPeakT = a.peakSample.t
        lastPeakDps = a.peak
        val g = a.startGrav.length()
        val elev = if (g == 0.0) 0.0 else Math.toDegrees(asin((a.startGrav.z / g).coerceIn(-1.0, 1.0)))
        return DetectedSwing(peakT, power, side, shot, contact, a.peak, tilt, elev, faceElev, contact?.let { tipElevation(it) },
            averageTravel(nearPoints), a.q, a.lastT)
    }
}

class Calibrator {
    private val neutral = ArrayList<MotionSample>()
    private var peak: MotionSample? = null
    private var peakMag = 0.0

    fun pushNeutral(s: MotionSample) { neutral.add(s) }

    /** Restarts the hold, e.g. when the phone moves before it completes. */
    fun clearNeutral() { neutral.clear() }

    fun pushForehand(s: MotionSample) {
        val m = rotVec(s).length()
        if (m > peakMag) { peakMag = m; peak = s }
    }

    fun result(): Calibration? {
        val p = peak ?: return null
        if (peakMag < SwingConfig.START_DPS || neutral.isEmpty()) return null
        val r = rotVec(p)
        val l = r.length()
        return Calibration(avgGrav(neutral), Vec3(r.x / l, r.y / l, r.z / l), forwardFromHold(neutral.mapNotNull { it.rot }))
    }
}

object SetupConfig {
    /** Below this the phone counts as still while the player settles into their grip. */
    const val SETTLE_DPS = 80.0
    /** How long the phone must be still after the hold before the forehand is watched for. */
    const val SETTLE_MS = 400.0
    /**
     * How long after the swing begins the strongest turn is taken as the forehand. Long enough that
     * the forehand after a brisk backswing (up to ~0.55 s after it in calibration) is inside.
     */
    const val PEAK_WINDOW_MS = 1200.0
}

/**
 * The forehand part of setup. Motion right after the hold (turning the phone into the grip) is not
 * watched: the phone must first be still for SETTLE_MS. Then the strongest turn over PEAK_WINDOW_MS
 * from the first one past START_DPS is the forehand, so a weaker backswing before it does not win.
 */
class ForehandWindow(private val calibrator: Calibrator) {
    var armed = false
        private set
    private var stillSince = Double.NaN
    private var firstT = Double.NaN

    /** A swing has started since arming. */
    val swingSeen: Boolean get() = !firstT.isNaN()

    /** Feeds one sample; true once the forehand window has closed with a forehand captured. */
    fun push(s: MotionSample): Boolean {
        val mag = rotVec(s).length()
        if (!armed) {
            if (mag >= SetupConfig.SETTLE_DPS) {
                stillSince = Double.NaN
                return false
            }
            if (stillSince.isNaN()) stillSince = s.t
            if (s.t - stillSince >= SetupConfig.SETTLE_MS) armed = true
            return false
        }
        calibrator.pushForehand(s)
        if (firstT.isNaN()) {
            if (mag < SwingConfig.START_DPS) return false
            firstT = s.t
        }
        return s.t - firstT >= SetupConfig.PEAK_WINDOW_MS && calibrator.result() != null
    }
}
