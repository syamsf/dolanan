package dev.phonetennis.controller.motion

private class TossPoint(val t: Double, val angle: Double)

/**
 * Fires once when the gravity angle from neutral rises by at least RISE_DEG within WINDOW_MS
 * and the phone ends tilted screen-up relative to neutral. One toss until reset().
 */
class TossDetector(private val neutral: Vec3) {
    companion object {
        const val WINDOW_MS = 300.0
        const val RISE_DEG = 35.0
    }

    private val window = ArrayDeque<TossPoint>()
    private var fired = false

    fun reset() {
        window.clear()
        fired = false
    }

    fun update(s: MotionSample): Boolean {
        val angle = angleBetween(s.grav, neutral)
        window.addLast(TossPoint(s.t, angle))
        while (window.isNotEmpty() && window.first().t < s.t - WINDOW_MS) window.removeFirst()
        if (fired) return false
        val rise = angle - window.minOf { it.angle }
        if (rise < RISE_DEG || !screenUp(s.grav)) return false
        fired = true
        return true
    }

    private fun screenUp(g: Vec3): Boolean {
        val lg = g.length()
        val ln = neutral.length()
        if (lg == 0.0 || ln == 0.0) return false
        return g.z / lg > neutral.z / ln
    }
}
