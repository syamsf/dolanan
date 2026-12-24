package dev.phonetennis.controller.session

/** Less than this and the arrow is put back; the laptop judges it the same way. */
const val LEAST_PULL = 0.2

/**
 * The bow's string under a finger: moved on the UI thread, read on the sensor thread.
 * [onTick] gets 1..[TICKS] each time it tightens by a step, and nothing while it is held still: a steady buzz would
 * shake the aim. [onLoose] gets how far it was back as the finger lifted, or 0 when the pull was broken off.
 */
class BowString(private val onTick: (Int) -> Unit, private val onLoose: (Double) -> Unit) {
    /** How far it is back, 0..1; null without a finger on it. */
    @Volatile var pull: Double? = null
        private set
    private var tick = 0

    fun take() {
        tick = 0
        pull = 0.0
    }

    fun move(to: Double) {
        if (pull == null) return
        val p = to.coerceIn(0.0, 1.0)
        pull = p
        val now = (p * TICKS + 1e-9).toInt()
        for (n in tick + 1..now) onTick(n)
        // A finger resting on a step trembles over it, so it has to go back by half of one before that step ticks again.
        tick = maxOf(now, minOf(tick, (p * TICKS + 0.5).toInt()))
    }

    fun lift() = letGo(pull)

    /** The turn is over, or Android took the touch away: no shot. */
    fun breakOff() = letGo(pull?.let { 0.0 })

    private fun letGo(at: Double?) {
        at ?: return
        pull = null
        onLoose(at)
    }

    companion object {
        const val TICKS = 8
    }
}
