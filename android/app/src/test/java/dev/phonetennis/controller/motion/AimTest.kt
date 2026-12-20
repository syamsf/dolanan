package dev.phonetennis.controller.motion

import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull

class AimTest {
    private fun yaw(q: Quat, f: Double) = faceYaw(q, f)

    @Test fun `yaw sign - right is positive`() {
        assertEquals(30.0, yaw(facing(30.0), 0.0)!!, 1e-6)
        assertEquals(-30.0, yaw(facing(-30.0), 0.0)!!, 1e-6)
    }

    @Test fun `backhand face uses minus Z`() {
        assertEquals(20.0, yaw(facing(200.0), 0.0)!!, 1e-6)
        assertEquals(-20.0, yaw(facing(160.0), 0.0)!!, 1e-6)
    }

    @Test fun `yaw wraps around 180`() {
        assertEquals(20.0, yaw(facing(-170.0), 170.0)!!, 1e-6)
    }

    @Test fun `flat face gives no aim`() {
        assertNull(yaw(facing(0.0, 61.0), 0.0))
        assertNotNull(yaw(facing(0.0, 59.0), 0.0))
    }

    @Test fun `side-on face gives no aim`() {
        assertNull(yaw(facing(80.0), 0.0))
        assertEquals(70.0, yaw(facing(70.0), 0.0)!!, 1e-6)
    }

    @Test fun `forwardFromHold averages the screen heading`() {
        assertEquals(15.0, forwardFromHold(listOf(facing(10.0), facing(20.0)))!!, 1e-6)
        assertNull(forwardFromHold(emptyList()))
        assertNull(forwardFromHold(listOf(facing(0.0, 70.0))))
    }

    @Test fun `aimAt needs forward and contact`() {
        assertNull(AimTracker(null).aimAt(facing(10.0)))
        assertNull(AimTracker(0.0, 0.0).aimAt(null))
        assertEquals(10.0, AimTracker(0.0, 0.0).aimAt(facing(10.0))!!, 1e-6)
    }

    private fun feed(t: AimTracker, from: Int, to: Int, rate: Double = 0.0, grav: Vec3 = UP, rot: Quat? = facing(20.0)) {
        var ms = from
        while (ms <= to) { t.observe(MotionSample(ms.toDouble(), 0.0, rate, 0.0, grav, rot)); ms += 10 }
    }

    @Test fun `unanchored tracker gives no aim until a still hold anchors it`() {
        val t = AimTracker(10.0)
        assertNull(t.aimAt(facing(25.0)))
        feed(t, 0, 500, rot = facing(20.0))
        assertEquals(5.0, t.aimAt(facing(25.0))!!, 1e-6)
    }

    @Test fun `anchoring ignores the 40 degree gate`() {
        val t = AimTracker(null)
        feed(t, 0, 500, rot = facing(70.0))
        assertEquals(70.0, t.forwardDeg!!, 1e-6)
    }

    @Test fun `anchored tracker keeps calibration forward`() {
        val t = AimTracker(0.0, anchoredAt = 0.0)
        feed(t, 5, 5)
        assertEquals(20.0, t.aimAt(facing(20.0))!!, 1e-6)
    }

    @Test fun `a sample gap drops the anchor`() {
        val t = AimTracker(0.0, anchoredAt = 0.0)
        feed(t, 0, 100, rot = facing(30.0))
        feed(t, 400, 400, rot = facing(30.0))
        assertNull(t.aimAt(facing(20.0)))
        feed(t, 410, 900, rot = facing(30.0))
        assertEquals(30.0, t.forwardDeg!!, 1e-6)
        assertEquals(0.0, t.aimAt(facing(30.0))!!, 1e-6)
    }

    @Test fun `gap resets the still timer`() {
        val t = AimTracker(0.0, anchoredAt = 0.0)
        feed(t, 0, 400)
        feed(t, 700, 700)
        assertEquals(0.0, t.forwardDeg!!, 1e-9)
        assertNull(t.aimAt(facing(20.0)))
        feed(t, 710, 1190)
        assertNull(t.aimAt(facing(20.0)))
        feed(t, 1200, 1200)
        assertEquals(20.0, t.forwardDeg!!, 1e-6)
    }

    @Test fun `recentre nudges halfway after 500 ms still`() {
        val t = AimTracker(0.0, 0.0)
        feed(t, 0, 490); assertEquals(0.0, t.forwardDeg!!, 1e-9)
        feed(t, 500, 500); assertEquals(2.0, t.forwardDeg!!, 1e-6)
        feed(t, 510, 990); assertEquals(2.0, t.forwardDeg!!, 1e-6)
        feed(t, 1000, 1000); assertEquals(3.8, t.forwardDeg!!, 1e-6)
    }

    @Test fun `no recentre while moving, off-axis, tilted or rot-less`() {
        fun run(rate: Double = 0.0, grav: Vec3 = UP, rot: Quat? = facing(20.0)): Double {
            val t = AimTracker(0.0, 0.0); feed(t, 0, 1000, rate, grav, rot); return t.forwardDeg!!
        }
        assertEquals(0.0, run(rate = 40.0), 0.0); assertEquals(0.0, run(rot = facing(25.0)), 0.0)
        assertEquals(0.0, run(rot = facing(20.0, tiltUpDeg = 40.0)), 0.0); assertEquals(0.0, run(rot = null), 0.0)
    }

    @Test fun `a moving sample restarts the still timer`() {
        val t = AimTracker(0.0, 0.0)
        feed(t, 0, 400); feed(t, 410, 410, rate = 100.0); feed(t, 420, 810)
        assertEquals(0.0, t.forwardDeg!!, 1e-9)
    }

    @Test fun `steadyUpright needs still and an upright screen`() {
        fun s(rate: Double = 0.0, grav: Vec3 = pose(0.0), rot: Quat? = facing(0.0)) = MotionSample(0.0, 0.0, rate, 0.0, grav, rot)
        assertEquals(true, steadyUpright(s()))
        assertEquals(false, steadyUpright(s(rate = 40.0)))
        assertEquals(false, steadyUpright(s(rot = facing(0.0, tiltUpDeg = 40.0))))
        assertEquals(true, steadyUpright(s(rot = null, grav = pose(0.0))))
        assertEquals(false, steadyUpright(s(rot = null, grav = pose(45.0))))
    }

    @Test fun `forehands anchor an unanchored tracker`() {
        val t = AimTracker(null)
        t.learnSwing(facing(10.0), forehand = true)
        t.learnSwing(facing(-50.0), forehand = false) // backhands don't count
        t.learnSwing(facing(20.0), forehand = true)
        assertNull(t.aimAt(facing(20.0)))
        t.learnSwing(facing(30.0), forehand = true)
        assertEquals(20.0, t.forwardDeg!!, 1e-6)
        assertEquals(5.0, t.aimAt(facing(25.0))!!, 1e-6)
    }

    @Test fun `scattered forehands do not anchor`() {
        val t = AimTracker(null)
        listOf(0.0, 120.0, -120.0).forEach { t.learnSwing(facing(it), forehand = true) }
        assertNull(t.forwardDeg)
    }

    @Test fun `still hold anchors only where allowed`() {
        val t = AimTracker(null)
        var ms = 0
        while (ms <= 600) { t.observe(MotionSample(ms.toDouble(), 0.0, 0.0, 0.0, UP, facing(20.0)), allowStillAnchor = false); ms += 10 }
        assertNull(t.forwardDeg)
        while (ms <= 1200) { t.observe(MotionSample(ms.toDouble(), 0.0, 0.0, 0.0, UP, facing(20.0))); ms += 10 }
        assertEquals(20.0, t.forwardDeg!!, 1e-6)
    }

    @Test fun `swing direction is measured only from a forward set by a still hold`() {
        val held = AimTracker(0.0, anchoredAt = 0.0) // the setup hold
        assertEquals(45.0, held.pointHeading(Vec3(1.0, 1.0, 0.0))!!, 1e-6)

        val learnt = AimTracker(null)
        listOf(10.0, 20.0, 30.0).forEach { learnt.learnSwing(facing(it), forehand = true) }
        assertEquals(true, learnt.anchored)
        assertNull(learnt.pointHeading(Vec3(1.0, 1.0, 0.0))) // forehands set a different forward: lanes would shift

        val waiting = AimTracker(null)
        var ms = 0
        while (ms <= 600) { waiting.observe(MotionSample(ms.toDouble(), 0.0, 0.0, 0.0, UP, facing(20.0))); ms += 10 }
        assertEquals(25.0, waiting.pointHeading(Vec3(Math.sin(Math.toRadians(45.0)), Math.cos(Math.toRadians(45.0)), 0.0))!!, 1e-6)
    }

    @Test fun `a sample gap ends the held forward`() {
        val t = AimTracker(0.0, anchoredAt = 0.0)
        feed(t, 0, 100, rot = facing(30.0))
        feed(t, 400, 400, rot = facing(30.0))
        listOf(10.0, 20.0, 30.0).forEach { t.learnSwing(facing(it), forehand = true) }
        assertNull(t.pointHeading(Vec3(1.0, 1.0, 0.0)))
    }

    @Test fun relHeadingRightAndLeft() {
        val t = AimTracker(0.0, 0.0)
        assertEquals(45.0, t.relHeading(Vec3(1.0, 1.0, 0.0))!!, 1e-6)
        assertEquals(-45.0, t.relHeading(Vec3(-1.0, 1.0, 0.0))!!, 1e-6)
        assertNull(t.relHeading(Vec3(0.1, 0.1, 1.0)))
        assertNull(AimTracker(null).relHeading(Vec3(1.0, 1.0, 0.0)))
    }

    @Test fun faceHeadingRawIgnoresTheAimLimits() {
        val t = AimTracker(0.0, 0.0)
        assertEquals(0.0, t.faceHeadingRaw(facing(0.0, 61.0))!!, 1e-6) // past faceYaw's 0.5 limit, above the 0.3 floor
        assertEquals(80.0, t.faceHeadingRaw(facing(80.0))!!, 1e-6)
        assertEquals(20.0, t.faceHeadingRaw(facing(200.0))!!, 1e-6)
        assertNull(t.faceHeadingRaw(facing(0.0, 80.0)))
    }
}
