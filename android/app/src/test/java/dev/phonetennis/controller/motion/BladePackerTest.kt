package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BladePackerTest {
    private val still = floatArrayOf(0f, 0f, 0f)
    private val q = Quat(1.0, 0.0, 0.0, 0.0)

    @Test fun putsTwoReadingsInAMessageTheLastOneAtItsTime() {
        val p = BladePacker()
        assertNull(p.push(100.0, floatArrayOf(1f, 0f, -2f), floatArrayOf(0f, 9.876f, 0f), q))
        val m = p.push(105.0, floatArrayOf(3.14159f, 0f, 0f), floatArrayOf(-0.5f, 0f, 0f), Quat(0.5, -0.5, 0.5, 0.5))!!
        assertEquals(105.0, m.t, 0.0)
        assertEquals(listOf(0.5, -0.5, 0.5, 0.5), m.q)
        assertEquals(listOf(57, 0, -115, 0, 988, 0, 180, 0, 0, -50, 0, 0), m.g)
    }

    @Test fun tellsHowFarApartTheReadingsReallyAre() {
        val p = BladePacker()
        fun steps(times: List<Double>) = times.mapNotNull { p.push(it, still, still, q)?.step }
        assertEquals(listOf(5.0, 9.0), steps(listOf(0.0, 9.0, 18.0, 27.0)))
        assertEquals(listOf(5.0), steps(listOf(900.0, 905.0))) // after a hole in the readings nobody knows
        p.reset()
        assertNull(p.push(910.0, still, still, q))
        assertEquals(listOf(5.0), steps(listOf(915.0)))
    }
}
