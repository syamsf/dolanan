package dev.phonetennis.controller.session

/** How long after letting go a swing still counts as a drop shot, ms: a thumb slips during the swing. */
private const val GRACE_MS = 250.0

/** Whether the drop-shot button is held. Pressed on the UI thread, read on the sensor thread. [now] is the phone clock, ms. */
class DropHold(private val now: () -> Double) {
    /** When it was let go: +infinity while held, -infinity if it never was. */
    @Volatile private var until = Double.NEGATIVE_INFINITY

    fun press() { until = Double.POSITIVE_INFINITY }

    fun release() { if (until == Double.POSITIVE_INFINITY) until = now() }

    /** The button has gone: nothing is held any more, and no swing counts for it. */
    fun clear() { until = Double.NEGATIVE_INFINITY }

    /** Held at phone time [t], or let go just before it. */
    fun heldNear(t: Double): Boolean = t - until <= GRACE_MS
}
