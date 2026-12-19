package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.math.hypot

class CalibratorTest {
    private fun sample(t: Double, mag: Double) =
        MotionSample(t = t, a = mag * 0.8, b = 0.0, g = mag * 0.6, grav = UP)

    @Test fun nullWithNoForehandSwing() {
        val c = Calibrator()
        c.pushNeutral(sample(0.0, 0.0))
        c.pushForehand(sample(10.0, 100.0))
        assertNull(c.result())
    }

    @Test fun nullWithNoNeutralSamples() {
        val c = Calibrator()
        c.pushForehand(sample(10.0, 1000.0))
        assertNull(c.result())
    }

    @Test fun unitForeAxisAndAveragedNeutral() {
        val c = Calibrator()
        c.pushNeutral(sample(0.0, 0.0))
        c.pushForehand(sample(10.0, 500.0))
        c.pushForehand(sample(20.0, 1000.0))
        c.pushForehand(sample(30.0, 300.0))
        val r = c.result()
        assertNotNull(r)
        r!!
        assertEquals(1.0, hypot(hypot(r.foreAxis.x, r.foreAxis.y), r.foreAxis.z), 1e-6)
        assertEquals(0.6, r.foreAxis.y, 1e-6)
        assertEquals(0.8, r.foreAxis.z, 1e-6)
        assertEquals(UP, r.neutralGrav)
    }

    @Test fun angleBetweenMeasuresDegrees() {
        assertEquals(90.0, angleBetween(Vec3(0.0, 0.0, 9.8), Vec3(0.0, 9.8, 0.0)), 1e-6)
        assertEquals(0.0, angleBetween(Vec3(0.0, 0.0, 1.0), Vec3(0.0, 0.0, 5.0)), 1e-6)
    }

    @Test fun angleBetweenZeroVectorIsZero() {
        assertEquals(0.0, angleBetween(Vec3(0.0, 0.0, 0.0), Vec3(1.0, 0.0, 0.0)), 0.0)
    }

    @Test fun forwardComesFromNeutralRotation() {
        val c = Calibrator()
        c.pushNeutral(sample(0.0, 0.0).copy(rot = facing(12.0)))
        c.pushNeutral(sample(10.0, 0.0).copy(rot = facing(12.0)))
        c.pushForehand(sample(20.0, 1000.0))
        assertEquals(12.0, c.result()!!.forwardDeg!!, 0.5)
    }

    @Test fun noRotationMeansNullForward() {
        val c = Calibrator()
        c.pushNeutral(sample(0.0, 0.0))
        c.pushForehand(sample(20.0, 1000.0))
        val r = c.result()
        assertNotNull(r)
        assertNull(r!!.forwardDeg)
    }
}
