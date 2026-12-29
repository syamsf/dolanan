package dev.phonetennis.controller.motion

import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Test

class RaiseDetectorTest {
    /** Held with the top edge [deg] above level, turning at [dps], from [t0] for [ms]. */
    private fun held(deg: Double, t0: Int, ms: Int, dps: Double = 5.0) = (0..ms step 10).map {
        val r = Math.toRadians(deg)
        MotionSample((t0 + it).toDouble(), dps, 0.0, 0.0, Vec3(0.0, 9.8 * sin(r), 9.8 * cos(r)))
    }
    private fun times(d: RaiseDetector, ss: List<MotionSample>, wanted: Boolean = true) = ss.count { d.update(it, wanted) }

    @Test fun `straight up and still for half a second, once`() {
        val d = RaiseDetector()
        assertEquals(0, times(d, held(85.0, 0, 480)))
        assertEquals(1, times(d, held(85.0, 490, 2000)))
    }

    @Test fun `not as a racket is held between shots, nor upside down`() {
        assertEquals(0, times(RaiseDetector(), held(55.0, 0, 3000)))
        assertEquals(0, times(RaiseDetector(), held(-85.0, 0, 3000)))
    }

    @Test fun `not while it is swung`() {
        assertEquals(0, times(RaiseDetector(), held(85.0, 0, 3000, dps = 400.0)))
        assertEquals("the time begins anew", 0, times(RaiseDetector(), held(85.0, 0, 400) + held(85.0, 410, 20, 400.0) + held(85.0, 440, 400)))
    }

    @Test fun `lowered and raised once more, it says so again`() {
        val d = RaiseDetector()
        assertEquals(1, times(d, held(85.0, 0, 1500)))
        assertEquals(1, times(d, held(40.0, 1510, 200) + held(85.0, 1720, 1000)))
    }

    @Test fun `only while the meter is full, and again for the next one`() {
        val d = RaiseDetector()
        assertEquals(0, times(d, held(85.0, 0, 2000), wanted = false))
        assertEquals(1, times(d, held(85.0, 2010, 1000)))
        times(d, held(85.0, 3020, 20), wanted = false)
        assertEquals(1, times(d, held(85.0, 3050, 1000)))
    }
}
