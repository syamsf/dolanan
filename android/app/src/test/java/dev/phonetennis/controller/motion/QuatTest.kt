package dev.phonetennis.controller.motion

import org.junit.Test
import org.junit.Assert.assertEquals

class QuatTest {
    private fun assertVec(e: Vec3, a: Vec3, tol: Double = 1e-9) {
        assertEquals(e.x, a.x, tol); assertEquals(e.y, a.y, tol); assertEquals(e.z, a.z, tol)
    }

    @Test fun `base pose maps device Z to world Y and device Y to world up`() {
        assertVec(Vec3(0.0, 1.0, 0.0), facing(0.0).rotate(Vec3(0.0, 0.0, 1.0)))
        assertVec(Vec3(0.0, 0.0, 1.0), facing(0.0).rotate(Vec3(0.0, 1.0, 0.0)))
    }

    @Test fun `fromRotationVector derives w when null`() {
        val q = Quat.axisAngle(Vec3(0.0, 0.0, 1.0), 40.0)
        val a = Quat.fromRotationVector(q.x, q.y, q.z, null)
        val b = Quat.fromRotationVector(q.x, q.y, q.z, q.w)
        assertEquals(b.w, a.w, 1e-9); assertEquals(b.x, a.x, 1e-9)
        assertEquals(b.y, a.y, 1e-9); assertEquals(b.z, a.z, 1e-9)
    }

    @Test fun `integrateGyro turns the face right`() {
        var q = facing(0.0)
        for (i in 0 until 100) q = integrateGyro(q, MotionSample(i * 10.0, 0.0, 0.0, -90.0, UP), 10.0)
        assertEquals(90.0, headingDeg(q.rotate(Vec3(0.0, 0.0, 1.0))), 0.5)
    }
}
