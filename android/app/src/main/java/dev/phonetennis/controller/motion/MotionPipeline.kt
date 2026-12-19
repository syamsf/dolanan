package dev.phonetennis.controller.motion

import dev.phonetennis.controller.protocol.PhoneMsg
import kotlin.math.abs
import kotlin.math.asin

class MotionPipeline(cal: Calibration, private val leftHanded: () -> Boolean, anchoredAt: Double? = null) {
    companion object {
        const val SUPPRESS_AFTER_TOSS_MS = 250.0
        const val FOLLOW_END_DPS = 100.0
        const val FOLLOW_MAX_MS = 300.0
    }

    private val swings = SwingDetector(cal)
    private val aim = AimTracker(cal.forwardDeg, anchoredAt)
    private val toss = TossDetector(cal.neutralGrav)

    /** Receives one line per swing and per forward change; diagnostics only. */
    @Volatile var onDebug: ((String) -> Unit)? = null
    private var loggedFwd: Double? = null
    private var loggedAnchored = false

    /**
     * Follow-through of the last swing, for the debug log only. The detector ends a swing just after
     * contact, so the orientation is carried on here from its last tracked value until the rotation
     * settles (under FOLLOW_END_DPS) or FOLLOW_MAX_MS after the peak.
     */
    private class Follow(var q: Quat, var t: Double, val peakT: Double)
    private var follow: Follow? = null

    /** Re-centres the aim forward while the phone rests; for the Waiting screen. */
    fun observe(s: MotionSample) = track(s, allowStillAnchor = true)

    private fun track(s: MotionSample, allowStillAnchor: Boolean) {
        aim.observe(s, allowStillAnchor)
        val log = onDebug ?: return
        val f = aim.forwardDeg
        val moved = f != null && (loggedFwd == null || abs(wrapDeg(f - loggedFwd!!)) >= 0.5)
        if (moved || aim.anchored != loggedAnchored) {
            log("forward ${if (aim.anchored) "anchored" else "unanchored"} fwd=${f?.let { "%.1f".format(java.util.Locale.ROOT, it) } ?: "none"} t=${s.t.toLong()}")
            loggedFwd = f
            loggedAnchored = aim.anchored
        }
    }

    fun push(s: MotionSample, prompt: String?): List<PhoneMsg> {
        val out = ArrayList<PhoneMsg>(1)
        track(s, allowStillAnchor = false)
        if (prompt == "serve" && toss.update(s)) {
            out.add(PhoneMsg.ServeReady(s.t))
            swings.suppressUntil(s.t + SUPPRESS_AFTER_TOSS_MS)
        }
        val finished = swings.push(s)
        stepFollow(s)
        finished?.let {
            val side = if (leftHanded()) (if (it.side == "fore") "back" else "fore") else it.side
            val tipDeg = it.tipDeg?.coerceIn(-90.0, 90.0)
            val aimDeg = aim.aimAt(it.contact)
            aim.learnSwing(it.contact, forehand = it.side == "fore")
            out.add(PhoneMsg.Swing(it.t, it.power, side, it.shot, aimDeg, tipDeg))
            onDebug?.invoke(
                "swing side=$side shot=${it.shot} power=${"%.2f".format(java.util.Locale.ROOT, it.power)} " +
                    "peak=${it.peakDps.toLong()}dps tilt=${"%.1f".format(java.util.Locale.ROOT, it.tiltDeg)} faceElev=${it.faceElevDeg?.let { e -> "%.1f".format(java.util.Locale.ROOT, e) } ?: "none"} elev=${"%.1f".format(java.util.Locale.ROOT, it.elevDeg)} aim=${aimDeg?.let { a -> "%.1f".format(java.util.Locale.ROOT, a) } ?: "none(timing)"} " +
                    "tip=${tipDeg?.let { d -> "%.1f".format(java.util.Locale.ROOT, d) } ?: "none"} " +
                    aim.describe(it.contact) +
                    " faceAt=${fmt(it.contact?.let { q -> aim.faceHeadingRaw(q) })} travel=${fmt(it.travel?.let { v -> aim.relHeading(v) })} " +
                    "tipDir=${fmt(it.contact?.let { q -> aim.relHeading(q.rotate(Vec3(0.0, 1.0, 0.0))) })}",
            )
            val end = it.trackEnd
            follow = if (end != null && onDebug != null) Follow(end, it.trackEndT, it.t) else null
        }
        return out
    }

    private fun fmt(d: Double?) = if (d == null) "none" else "%.1f".format(java.util.Locale.ROOT, d)

    /** Advances the follow-through tracker by one sample; logs and clears it when it ends. */
    private fun stepFollow(s: MotionSample) {
        val f = follow ?: return
        if (swings.inSwing) {
            follow = null
            onDebug?.invoke("follow follow=none tipEnd=none")
            return
        }
        val slow = Vec3(s.b, s.g, s.a).length() < FOLLOW_END_DPS
        if (!slow) {
            f.q = integrateGyro(f.q, s, s.t - f.t)
            f.t = s.t
        }
        if (slow || s.t - f.peakT >= FOLLOW_MAX_MS) {
            follow = null
            val top = f.q.rotate(Vec3(0.0, 1.0, 0.0))
            val tipEnd = Math.toDegrees(asin(top.z.coerceIn(-1.0, 1.0)))
            onDebug?.invoke("follow follow=${fmt(aim.relHeading(top))} tipEnd=${fmt(tipEnd)}")
        }
    }

    /** Reset the toss detector when the serve prompt clears so the next prompt can toss again. */
    fun onPromptChanged(prompt: Boolean) {
        if (!prompt) toss.reset()
    }
}
