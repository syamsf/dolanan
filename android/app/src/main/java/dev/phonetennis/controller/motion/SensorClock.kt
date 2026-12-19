package dev.phonetennis.controller.motion

object SensorClock {
    enum class Base { SENSOR, ARRIVAL }

    private const val MAX_DIFF_NANOS = 100_000_000L

    /** Use the sensor event timestamps when they share the elapsedRealtime clock, else arrival time. */
    fun chooseBase(firstEventNanos: Long, nowElapsedNanos: Long): Base =
        if (kotlin.math.abs(firstEventNanos - nowElapsedNanos) <= MAX_DIFF_NANOS) Base.SENSOR else Base.ARRIVAL

    fun eventMs(base: Base, eventNanos: Long, arrivalElapsedNanos: Long): Double =
        (if (base == Base.SENSOR) eventNanos else arrivalElapsedNanos) / 1e6
}
