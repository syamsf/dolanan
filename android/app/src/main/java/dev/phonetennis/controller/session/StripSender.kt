package dev.phonetennis.controller.session

import kotlin.math.abs
import kotlin.math.sign

/** Where a finger is on the strip that stands for a movement, told at most 60 times a second, and never without its last place. */
class StripSender(private val send: (t: Double, x: Double) -> Unit) {
    private var place: Double? = null
    private var last = Double.NEGATIVE_INFINITY
    private var seen = Double.POSITIVE_INFINITY
    /** No finger is on it. */
    private var free = false
    /** Where the hand is, from -1, back, to 1, forward. */
    var at = 0.0
        private set

    /** [x]: from -1, back, to 1, forward. */
    fun move(x: Double) { if (x.isFinite()) place = x.coerceIn(-1.0, 1.0) }

    /** The finger went [by] so much further. The hand goes on from where it was: it does not jump to where a finger comes down. */
    fun drag(by: Double) {
        free = false
        at = (at + by).coerceIn(-1.0, 1.0)
        move(at)
    }

    /** The finger is off: the hand goes back to the middle, so that a second swipe can go the same way as the first. */
    fun letGo() { free = true }

    /** Another movement begins. The game may have heard the end of the last stroke only after that: so it is told. */
    fun middle() {
        free = false
        place = if (at == 0.0) null else 0.0
        at = 0.0
    }

    /** To be called for each picture. */
    fun tick(nowMs: Double) {
        if (free) back((nowMs - seen).coerceIn(0.0, 50.0) / 1000 * BACK)
        seen = nowMs
        val x = place ?: return
        if (nowMs - last < EVERY_MS) return
        last = nowMs
        place = null
        send(nowMs, x)
    }

    private fun back(by: Double) {
        if (at == 0.0) return
        at = if (abs(at) <= by) 0.0 else at - sign(at) * by
        move(at)
    }

    private companion object {
        /** So fast it goes back, reaches a second: slower than any stroke that counts. */
        const val BACK = 3.0
        const val EVERY_MS = 1000.0 / 60
    }
}
