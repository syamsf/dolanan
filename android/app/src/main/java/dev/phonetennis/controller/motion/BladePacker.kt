package dev.phonetennis.controller.motion

import dev.phonetennis.controller.protocol.PhoneMsg
import kotlin.math.roundToInt

/** Readings of a phone that is a sword, put [IN_ONE] in a message. Used on the sensor thread only. */
class BladePacker {
    private val numbers = ArrayList<Int>()
    /** When the last message's last reading was made, ms. */
    private var sentAt: Double? = null

    /** A reading at [t], ms: turning about the phone's x y z in rad/s, the push along them without gravity in m/s2, and how it is turned. */
    fun push(t: Double, turn: FloatArray, push: FloatArray, q: Quat): PhoneMsg.Blade? {
        for (i in 0..2) numbers += Math.toDegrees(turn[i].toDouble()).roundToInt()
        for (i in 0..2) numbers += (push[i] * 100).roundToInt()
        if (numbers.size < 6 * IN_ONE) return null
        // Not every phone keeps to the pace it was asked for.
        val step = sentAt?.let { (t - it) / IN_ONE }?.takeIf { it in 1.0..50.0 } ?: STEP_MS
        sentAt = t
        return PhoneMsg.Blade(t, listOf(q.w, q.x, q.y, q.z), step, numbers.toList()).also { numbers.clear() }
    }

    fun reset() {
        numbers.clear()
        sentAt = null
    }

    companion object {
        const val STEP_MS = 5.0
        const val IN_ONE = 2
    }
}
