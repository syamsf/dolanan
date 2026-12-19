package dev.phonetennis.controller.motion

import dev.phonetennis.controller.protocol.PhoneMsg

class MotionPipeline(cal: Calibration, private val leftHanded: () -> Boolean, anchoredAt: Double? = null) {
    companion object {
        const val SUPPRESS_AFTER_TOSS_MS = 250.0
    }

    private val swings = SwingDetector(cal)
    private val aim = AimTracker(cal.forwardDeg, cal.neutralGrav, anchoredAt)
    private val toss = TossDetector(cal.neutralGrav)

    /** Re-centres the aim forward while the phone rests; for the Waiting screen. */
    fun observe(s: MotionSample) = aim.observe(s)

    fun push(s: MotionSample, servePrompt: Boolean): List<PhoneMsg> {
        val out = ArrayList<PhoneMsg>(1)
        aim.observe(s)
        if (servePrompt && toss.update(s)) {
            out.add(PhoneMsg.ServeReady(s.t))
            swings.suppressUntil(s.t + SUPPRESS_AFTER_TOSS_MS)
        }
        swings.push(s)?.let {
            val side = if (leftHanded()) (if (it.side == "fore") "back" else "fore") else it.side
            out.add(PhoneMsg.Swing(it.t, it.power, side, it.shot, aim.aimAt(it.contact)))
        }
        return out
    }

    /** Reset the toss detector when the serve prompt clears so the next prompt can toss again. */
    fun onPromptChanged(prompt: Boolean) {
        if (!prompt) toss.reset()
    }
}
