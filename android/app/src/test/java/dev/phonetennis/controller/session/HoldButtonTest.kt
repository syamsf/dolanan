package dev.phonetennis.controller.session

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HoldButtonTest {
    @Test fun isDownFromThePressToTheRelease() {
        val b = HoldButton()
        assertFalse(b.down)
        b.press()
        assertTrue(b.down)
        b.release()
        assertFalse(b.down)
    }
}
