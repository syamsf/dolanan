package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.math.PI
import kotlin.math.sin

class AxisMappingTest {
    private val g = floatArrayOf(0f, 0f, 9.8f)

    @Test fun xRotationIsBeta() {
        val s = sampleFromAndroid(5.0, floatArrayOf(1f, 0f, 0f), g)
        assertEquals(57.2958, s.b, 1e-3)
        assertEquals(0.0, s.a, 0.0)
        assertEquals(0.0, s.g, 0.0)
        assertEquals(5.0, s.t, 0.0)
    }

    @Test fun yIsGammaZIsAlpha() {
        val s = sampleFromAndroid(0.0, floatArrayOf(0f, 1f, 2f), g)
        assertEquals(57.2958, s.g, 1e-3)
        assertEquals(114.5916, s.a, 1e-3)
    }

    @Test fun gravityPassesThroughUnchanged() {
        val s = sampleFromAndroid(0.0, floatArrayOf(0f, 0f, 0f), floatArrayOf(1f, -2f, 9.8f))
        assertEquals(Vec3(1.0, -2.0, 9.8f.toDouble()), s.grav)
    }

    @Test fun rotationVectorMapsToRot() {
        val id = sampleFromAndroid(0.0, floatArrayOf(0f, 0f, 0f), g, floatArrayOf(0f, 0f, 0f, 1f)).rot!!
        val v = id.rotate(Vec3(1.0, 2.0, 3.0))
        assertEquals(1.0, v.x, 1e-9); assertEquals(2.0, v.y, 1e-9); assertEquals(3.0, v.z, 1e-9)

        val q = sampleFromAndroid(0.0, floatArrayOf(0f, 0f, 0f), g, floatArrayOf(0f, 0f, sin(PI / 4).toFloat())).rot!!
        val r = q.rotate(Vec3(1.0, 0.0, 0.0))
        assertEquals(0.0, r.x, 1e-6); assertEquals(1.0, r.y, 1e-6); assertEquals(0.0, r.z, 1e-6)
    }

    @Test fun missingOrShortRotationVectorIsNull() {
        assertNull(sampleFromAndroid(0.0, floatArrayOf(0f, 0f, 0f), g).rot)
        assertNull(sampleFromAndroid(0.0, floatArrayOf(0f, 0f, 0f), g, floatArrayOf(0f, 0f)).rot)
    }
}
