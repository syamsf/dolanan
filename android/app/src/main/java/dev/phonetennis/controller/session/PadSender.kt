package dev.phonetennis.controller.session

import kotlin.math.hypot
import kotlin.math.round

/** How far a thumb goes from where it landed to run as fast as one can, dp; and so much of that is still no running. */
const val STICK_REACH = 56.0
private const val STICK_DEAD = 0.12

/** What a thumb [right] and [up] of where it landed, dp, does to the stick: each -1..1, and together never more than 1. It begins gently at the edge of the dead middle. */
fun stickAt(right: Double, up: Double): Pair<Double, Double> {
    val far = hypot(right, up)
    if (!far.isFinite() || far <= STICK_DEAD * STICK_REACH) return 0.0 to 0.0
    val k = ((far / STICK_REACH - STICK_DEAD) / (1 - STICK_DEAD)).coerceAtMost(1.0)
    return right / far * k to up / far * k
}

/**
 * Tells the game of a thumb on the pad: at most 30 times a second when it moves, now and then while it only rests there, and more than once when it
 * has gone, as one message may be lost. [wake]: there is something to tell from now on, until [busy] is over; [tick] is to be called meanwhile.
 */
class PadSender(private val wake: () -> Unit = {}, private val send: (t: Double, x: Double, y: Double) -> Unit) {
    private var held = false
    /** How many times what it is now is still to be told, once the thumb is gone. */
    private var again = 0
    private var x = 0.0
    private var y = 0.0
    private var told: Pair<Double, Double>? = null
    private var toldAt = Double.NEGATIVE_INFINITY
    /** How far thumbs went in all, in widths of the pad. */
    private var wentX = 0.0
    private var wentY = 0.0

    val busy: Boolean get() = held || again > 0

    /** The app joins a game: the way that thumbs went begins anew. */
    fun joined() {
        held = false
        again = 0
        wentX = 0.0
        wentY = 0.0
        told = null
        toldAt = Double.NEGATIVE_INFINITY
    }

    /** A thumb landed on the stick. */
    fun stickDown() = down(0.0, 0.0)

    /** It is so far from where it landed, dp. */
    fun stick(right: Double, up: Double) {
        if (held) stickAt(right, up).let { (a, b) -> at(a, b) }
    }

    fun stickUp() {
        if (!held) return
        held = false
        at(0.0, 0.0)
        again = GONE_TIMES
        toldAt = Double.NEGATIVE_INFINITY // that it stands still is told at once
        wake()
    }

    /** A thumb landed on the pad that turns something. */
    fun turnDown() = down(wentX, wentY)

    /** It went so much further, in widths of the pad. */
    fun turn(right: Double, up: Double) {
        if (!held || !right.isFinite() || !up.isFinite()) return
        wentX += right
        wentY += up
        at(wentX, wentY)
    }

    fun turnUp() {
        if (!held) return
        held = false
        again = LAST_TIMES + if (told == x to y) 0 else 1
        wake()
    }

    private fun down(a: Double, b: Double) {
        held = true
        again = 0
        at(a, b)
        wake()
    }

    private fun at(a: Double, b: Double) {
        x = short(a)
        y = short(b)
    }

    fun tick(nowMs: Double) {
        val wait = when {
            again > 0 -> AGAIN_MS
            !held -> return
            told != x to y -> EVERY_MS
            else -> REST_MS
        }
        if (nowMs - toldAt < wait) return
        if (again > 0) again--
        told = x to y
        toldAt = nowMs
        send(nowMs, x, y)
    }

    private fun short(v: Double): Double = round(v * 10_000) / 10_000 + 0.0 // + 0: never -0

    private companion object {
        const val EVERY_MS = 1000.0 / 30
        const val REST_MS = 200.0
        const val AGAIN_MS = 40.0
        const val GONE_TIMES = 3
        const val LAST_TIMES = 2
    }
}
