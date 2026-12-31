package dev.phonetennis.controller.session

import kotlin.math.hypot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PadSenderTest {
    private data class Said(val t: Double, val x: Double, val y: Double)
    private val sent = mutableListOf<Said>()
    private var woken = 0
    private val pad = PadSender({ woken++ }) { t, x, y -> sent += Said(t, x, y) }
    private fun run(from: Int, to: Int, each: (Int) -> Unit = {}) { for (ms in from until to) { each(ms); pad.tick(ms.toDouble()) } }
    private fun places() = sent.map { it.x to it.y }

    @Test fun `the stick goes to its end and no further, with a middle that is still`() {
        assertEquals(0.0 to 0.0, stickAt(0.0, 0.0))
        assertEquals("a thumb trembles", 0.0 to 0.0, stickAt(4.0, -5.0))
        assertEquals(1.0 to 0.0, stickAt(STICK_REACH, 0.0))
        assertEquals(0.0 to -1.0, stickAt(0.0, -500.0))
        val (x, y) = stickAt(300.0, 300.0)
        assertEquals(1.0, hypot(x, y), 1e-9)
        assertEquals(x, y, 1e-9)
        assertEquals("no jump at the edge of the middle", 0.0, stickAt(0.121 * STICK_REACH, 0.0).first, 0.01)
        assertEquals(0.5, stickAt(0.56 * STICK_REACH, 0.0).first, 1e-9)
        assertEquals(0.0 to 0.0, stickAt(Double.NaN, 1.0))
    }

    @Test fun `at most 30 a second, however often the thumb moves`() {
        pad.stickDown()
        run(0, 1000) { pad.stick(it / 20.0, 0.0) }
        assertTrue("${sent.size}", sent.size in 24..30)
        assertTrue(sent.zipWithNext().all { (a, b) -> b.t - a.t >= 33 })
    }

    @Test fun `a thumb that rests is told of now and then, and one that is not there never`() {
        run(0, 1000)
        assertEquals(0, sent.size)
        pad.stickDown()
        pad.stick(100.0, 0.0)
        run(1000, 2000)
        assertEquals(List(5) { 1000.0 + 200 * it to 1.0 }, sent.map { it.t to it.x })
    }

    @Test fun `once it is gone the stick stands still, told at once and three times`() {
        pad.stickDown()
        pad.stick(0.0, 100.0)
        run(0, 10)
        pad.stickUp()
        assertTrue(pad.busy)
        run(10, 1000)
        assertEquals(listOf(0.0 to 1.0, 0.0 to 0.0, 0.0 to 0.0, 0.0 to 0.0), places())
        assertEquals(listOf(10.0, 50.0, 90.0), sent.drop(1).map { it.t })
        assertFalse(pad.busy)
    }

    @Test fun `a new touch is not stopped by the end of the last one`() {
        pad.stickDown(); pad.stick(100.0, 0.0); run(0, 5); pad.stickUp(); run(5, 6)
        pad.stickDown(); pad.stick(-100.0, 0.0)
        run(6, 400)
        assertEquals(listOf(1.0, 0.0, -1.0, -1.0), places().map { it.first })
    }

    @Test fun `without a thumb on it nothing moves, and lifting twice is lifting once`() {
        pad.stick(50.0, 0.0); pad.turn(1.0, 0.0); pad.stickUp(); pad.turnUp()
        run(0, 500)
        assertEquals(0, sent.size)
        assertEquals(0, woken)
    }

    @Test fun `the way that thumbs went adds up over all touches`() {
        pad.turnDown(); pad.turn(0.25, 0.1); run(0, 50); pad.turnUp(); run(50, 500)
        pad.turnDown(); pad.turn(-0.75, 0.1); run(500, 550); pad.turnUp(); run(550, 1000)
        assertEquals(listOf(0.25 to 0.1, 0.25 to 0.1, 0.25 to 0.1, -0.5 to 0.2, -0.5 to 0.2, -0.5 to 0.2), places())
        pad.joined()
        pad.turnDown(); pad.turn(0.1, 0.0); run(1000, 1010)
        assertEquals("a new game", 0.1 to 0.0, places().last())
    }

    @Test fun `the last bit before the thumb was lifted is not lost`() {
        pad.turnDown(); pad.turn(0.1, 0.0); run(0, 5)
        pad.turn(0.1, 0.0); pad.turnUp()
        run(5, 500)
        assertEquals(listOf(0.1, 0.2, 0.2, 0.2), places().map { it.first })
        pad.turnDown(); pad.turn(Double.NaN, 0.0); run(500, 510)
        assertEquals(0.2, sent.last().x, 0.0)
    }

    @Test fun `it asks to be looked after when there is something to tell`() {
        pad.stickDown()
        assertEquals(1, woken)
        assertTrue(pad.busy)
        run(0, 5); pad.stickUp()
        assertEquals(2, woken)
    }
}
