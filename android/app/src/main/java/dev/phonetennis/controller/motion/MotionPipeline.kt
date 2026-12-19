package dev.phonetennis.controller.motion

import dev.phonetennis.controller.protocol.PhoneMsg
import kotlin.math.abs

class MotionPipeline(cal: Calibration, private val leftHanded: () -> Boolean, anchoredAt: Double? = null) {
    companion object {
        const val SUPPRESS_AFTER_TOSS_MS = 250.0
    }

    private val swings = SwingDetector(cal)
    private val aim = AimTracker(cal.forwardDeg, anchoredAt)
    private val toss = TossDetector(cal.neutralGrav)

    /** Receives one line per swing and per forward change; diagnostics only. */
    @Volatile var onDebug: ((String) -> Unit)? = null
    private var loggedFwd: Double? = null
    private var loggedAnchored = false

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
        swings.push(s)?.let {
            val side = if (leftHanded()) (if (it.side == "fore") "back" else "fore") else it.side
            val tipDeg = it.tipDeg?.coerceIn(-90.0, 90.0)
            val aimDeg = aim.aimAt(it.contact)
            aim.learnSwing(it.contact, forehand = it.side == "fore")
            out.add(PhoneMsg.Swing(it.t, it.power, side, it.shot, aimDeg, tipDeg))
            onDebug?.invoke(
                "swing side=$side shot=${it.shot} power=${"%.2f".format(java.util.Locale.ROOT, it.power)} " +
                    "peak=${it.peakDps.toLong()}dps tilt=${"%.1f".format(java.util.Locale.ROOT, it.tiltDeg)} faceElev=${it.faceElevDeg?.let { e -> "%.1f".format(java.util.Locale.ROOT, e) } ?: "none"} elev=${"%.1f".format(java.util.Locale.ROOT, it.elevDeg)} aim=${aimDeg?.let { a -> "%.1f".format(java.util.Locale.ROOT, a) } ?: "none(timing)"} " +
                    "tip=${tipDeg?.let { d -> "%.1f".format(java.util.Locale.ROOT, d) } ?: "none"} " +
                    aim.describe(it.contact),
            )
        }
        return out
    }

    /** Reset the toss detector when the serve prompt clears so the next prompt can toss again. */
    fun onPromptChanged(prompt: Boolean) {
        if (!prompt) toss.reset()
    }
}
