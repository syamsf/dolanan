package dev.phonetennis.controller.prefs

import dev.phonetennis.controller.motion.Calibration
import dev.phonetennis.controller.motion.Vec3
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CalibrationCodecTest {
    @Test fun roundTrip() {
        val c = Calibration(Vec3(0.1, -9.7, 1.25), Vec3(0.6, 0.0, -0.8))
        assertEquals(c, decodeCalibration(encodeCalibration(c)))
    }

    @Test fun garbageIsNull() {
        assertNull(decodeCalibration("x"))
        assertNull(decodeCalibration("[1,2]"))
        assertNull(decodeCalibration("{\"a\":1}"))
        assertNull(decodeCalibration("[\"a\",1,2,3,4,5]"))
    }

    @Test fun nullIsNull() {
        assertNull(decodeCalibration(null))
    }

    @Test fun roundTripWithForward() {
        val c = Calibration(Vec3(0.1, -9.7, 1.25), Vec3(0.6, 0.0, -0.8), -33.5)
        assertEquals(c, decodeCalibration(encodeCalibration(c)))
    }

    @Test fun oldSixNumberCalibrationDecodesWithoutForward() {
        assertEquals(
            Calibration(Vec3(0.1, -9.7, 1.25), Vec3(0.6, 0.0, -0.8), null),
            decodeCalibration("[0.1,-9.7,1.25,0.6,0.0,-0.8]"),
        )
    }

    @Test fun withoutForwardEncodesSixNumbers() {
        val s = encodeCalibration(Calibration(Vec3(0.1, -9.7, 1.25), Vec3(0.6, 0.0, -0.8)))
        assertEquals(6, s.split(",").size)
    }

    @Test fun eightNumbersIsNull() {
        assertNull(decodeCalibration("[1,2,3,4,5,6,7,8]"))
    }
}
