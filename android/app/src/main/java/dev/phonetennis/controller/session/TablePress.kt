package dev.phonetennis.controller.session

/** A trigger under a finger: fires once, after the finger was on it for [HOLD_MS]. */
class TablePress(private val fire: () -> Unit) {
    /** The last time it was looked at; null without a finger. */
    private var last: Long? = null
    private var held = 0L
    private var fired = false

    fun down(nowMs: Long) {
        last = nowMs
        held = 0
        fired = false
    }

    /** How far it is, 0..1; to be asked at every picture. */
    fun tick(nowMs: Long): Float {
        val before = last ?: return 0f
        if (nowMs > before) {
            // After a hang the finger may be gone without this knowing it yet, so a long wait counts for little.
            held += (nowMs - before).coerceAtMost(MOST_MS)
            last = nowMs
        }
        if (held < HOLD_MS) return held / HOLD_MS.toFloat()
        if (!fired) {
            fired = true
            fire()
        }
        return 1f
    }

    fun up() { last = null }

    companion object {
        const val HOLD_MS = 600L
        private const val MOST_MS = 50L
    }
}
