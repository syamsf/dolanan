package dev.phonetennis.controller.session

/** Where a finger is on the strip that stands for a movement, told at most 60 times a second, and never without its last place. */
class StripSender(private val send: (t: Double, x: Double) -> Unit) {
    private var place: Double? = null
    private var last = Double.NEGATIVE_INFINITY

    /** [x]: from -1, back, to 1, forward. */
    fun move(x: Double) { if (x.isFinite()) place = x.coerceIn(-1.0, 1.0) }

    /** To be called for each picture. */
    fun tick(nowMs: Double) {
        val x = place ?: return
        if (nowMs - last < EVERY_MS) return
        last = nowMs
        place = null
        send(nowMs, x)
    }

    private companion object {
        const val EVERY_MS = 1000.0 / 60
    }
}
