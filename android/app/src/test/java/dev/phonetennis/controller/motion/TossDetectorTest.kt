package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Test

class TossDetectorTest {
    /** Gravity rises from neutral (45) to `toDeg` over durationMs at 100 Hz, from t0. */
    private fun rise(toDeg: Double, durationMs: Int, t0: Int): List<MotionSample> {
        val out = ArrayList<MotionSample>()
        var dt = 0
        while (dt <= durationMs) {
            val f = dt.toDouble() / durationMs
            out.add(mk((t0 + dt).toDouble(), FORE, 0.0, pose(45 + (toDeg - 45) * f)))
            dt += 10
        }
        return out
    }
    private fun idle(t0: Int, n: Int) = (0 until n).map { mk((t0 + it * 10).toDouble(), FORE, 0.0, UP) }
    private fun fires(d: TossDetector, ss: List<MotionSample>) = ss.count { d.update(it) }

    @Test fun fastRiseFiresOnce() {
        val d = TossDetector(UP)
        assertEquals(1, fires(d, idle(0, 30) + rise(95.0, 200, 300) + idle(510, 20)))
    }

    @Test fun slowRiseNeverFires() {
        val d = TossDetector(UP)
        assertEquals(0, fires(d, idle(0, 30) + rise(95.0, 1000, 300) + idle(1310, 20)))
    }

    @Test fun secondFlickBeforeResetDoesNotFire() {
        val d = TossDetector(UP)
        assertEquals(1, fires(d, idle(0, 30) + rise(95.0, 200, 300)))
        assertEquals(0, fires(d, idle(510, 10) + rise(95.0, 200, 700)))
    }

    @Test fun resetAllowsAnotherToss() {
        val d = TossDetector(UP)
        fires(d, idle(0, 30) + rise(95.0, 200, 300))
        d.reset()
        assertEquals(1, fires(d, idle(1000, 30) + rise(95.0, 200, 1300)))
    }

    @Test fun screenDownRiseDoesNotFire() {
        val d = TossDetector(UP)
        assertEquals(0, fires(d, idle(0, 30) + rise(-5.0, 200, 300) + idle(510, 20)))
    }
}
