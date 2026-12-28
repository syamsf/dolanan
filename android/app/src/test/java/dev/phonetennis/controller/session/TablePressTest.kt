package dev.phonetennis.controller.session

import org.junit.Assert.assertEquals
import org.junit.Test

class TablePressTest {
    private var shots = 0
    private val press = TablePress { shots++ }

    /** A picture every 10 ms, after [from] up to and with [to]; how far it is at the last. */
    private fun pictures(from: Long, to: Long): Float {
        var k = 0f
        for (t in from + 10..to step 10) k = press.tick(t)
        return k
    }

    @Test fun `fires once, 600 ms after the finger went down`() {
        press.down(1000)
        assertEquals(0f, press.tick(1000), 1e-6f)
        assertEquals(0.5f, pictures(1000, 1300), 1e-6f)
        pictures(1300, 1590)
        assertEquals(0, shots)
        assertEquals(1f, press.tick(1600), 1e-6f)
        pictures(1600, 9000)
        assertEquals(1, shots)
    }

    @Test fun `never when the finger is lifted before`() {
        press.down(0)
        pictures(0, 590)
        press.up()
        assertEquals(0f, pictures(590, 5000), 1e-6f)
        assertEquals(0, shots)
    }

    @Test fun `another touch starts anew`() {
        press.down(0)
        pictures(0, 500)
        press.up()
        press.down(550)
        pictures(550, 1140)
        assertEquals(0, shots)
        press.tick(1150)
        assertEquals(1, shots)
        press.up()
        press.down(2000)
        pictures(2000, 2600)
        assertEquals(2, shots)
    }

    @Test fun `a phone that hangs does not shoot, for the finger may be off by now`() {
        press.down(0)
        pictures(0, 100)
        press.tick(2000)
        press.up()
        assertEquals(0, shots)
    }

    @Test fun `a slow phone still shoots`() {
        press.down(0)
        for (t in 40L..600L step 40) press.tick(t)
        assertEquals(1, shots)
    }

    @Test fun `a picture from before the touch counts for nothing`() {
        press.down(1000)
        assertEquals(0f, press.tick(990), 1e-6f)
        assertEquals(0.1f, pictures(1000, 1060), 1e-6f)
    }

    @Test fun `nothing without a finger`() {
        assertEquals(0f, pictures(0, 10_000), 1e-6f)
        assertEquals(0, shots)
    }
}
