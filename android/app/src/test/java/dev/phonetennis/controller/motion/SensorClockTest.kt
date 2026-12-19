package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Test

class SensorClockTest {
    private val now = 10_000_000_000L

    @Test fun smallDiffChoosesSensor() {
        assertEquals(SensorClock.Base.SENSOR, SensorClock.chooseBase(now - 50_000_000L, now))
        assertEquals(SensorClock.Base.SENSOR, SensorClock.chooseBase(now + 100_000_000L, now))
    }

    @Test fun largeDiffChoosesArrival() {
        assertEquals(SensorClock.Base.ARRIVAL, SensorClock.chooseBase(now - 5_000_000_000L, now))
    }

    @Test fun eventMsPerBase() {
        assertEquals(1234.5, SensorClock.eventMs(SensorClock.Base.SENSOR, 1_234_500_000L, 9_000_000_000L), 1e-9)
        assertEquals(9000.0, SensorClock.eventMs(SensorClock.Base.ARRIVAL, 1_234_500_000L, 9_000_000_000L), 1e-9)
    }
}
