package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ForehandWindowTest {
    private fun still(from: Int, to: Int) =
        (from until to step 10).map { MotionSample(t = it.toDouble(), a = 0.0, b = 0.0, g = 0.0, grav = UP) }

    /** Feeds `samples` with neutral already held; returns the forehand axis and when the window closed. */
    private fun capture(samples: List<MotionSample>): Pair<Vec3, Double> {
        val c = Calibrator()
        c.pushNeutral(still(0, 10).first())
        val w = ForehandWindow(c)
        val done = samples.first { w.push(it) }
        return c.result()!!.foreAxis to done.t
    }

    @Test fun waitsForTheSettle() {
        assertEquals(80.0, SetupConfig.SETTLE_DPS, 0.0)
        assertEquals(400.0, SetupConfig.SETTLE_MS, 0.0)
        assertEquals(1200.0, SetupConfig.PEAK_WINDOW_MS, 0.0)
    }

    @Test fun armsOnlyAfterThePhoneIsStillFor400ms() {
        val w = ForehandWindow(Calibrator())
        still(0, 390).forEach { w.push(it) }
        assertFalse(w.armed)
        w.push(MotionSample(t = 390.0, a = 0.0, b = 100.0, g = 0.0, grav = UP)) // a twitch restarts the settle
        still(400, 790).forEach { w.push(it) }
        assertFalse(w.armed)
        still(790, 820).forEach { w.push(it) }
        assertTrue(w.armed)
    }

    @Test fun turningThePhoneIntoTheGripAfterTheBuzzIsNotTheForehand() {
        val roll = trace(800.0, Vec3(0.0, 1.0, 0.0), 200, UP, 0, 0)
        val forehand = trace(1000.0, FORE, 200, UP, 700) + still(1300, 2600)
        val (axis, _) = capture(roll + still(310, 700) + forehand)
        assertEquals(1.0, axis.x, 1e-6)
    }

    @Test fun aBriskBackswingDoesNotTakeTheForehandsPlace() {
        // Settled, then a backswing (crosses 400 dps at 640 ms, peak 600 at 700 ms) and the forehand
        // peaking at 1330 ms: past a 0.6 s window, inside 1.2 s.
        val back = trace(600.0, BACK, 400, UP, 0, 500).filter { it.t < 930 }
        val forehand = trace(1200.0, FORE, 200, UP, 930) + still(1540, 2600)
        val (axis, at) = capture(back + forehand)
        assertEquals(1.0, axis.x, 1e-6)
        assertEquals(1840.0, at, 0.0)
    }

    @Test fun noSwingYetMeansNotSeen() {
        val w = ForehandWindow(Calibrator())
        still(0, 500).forEach { w.push(it) }
        assertTrue(w.armed)
        assertFalse(w.swingSeen)
    }
}
