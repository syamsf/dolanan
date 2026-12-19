package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Test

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
}
