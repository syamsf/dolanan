package dev.phonetennis.controller.session

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BowStringTest {
    private val ticks = mutableListOf<Int>()
    private val shots = mutableListOf<Double>()
    private val string = BowString({ ticks += it }, { shots += it })

    @Test fun aPullIsReadWhileTheFingerIsOnItAndShotAsItLifts() {
        assertNull(string.pull)
        string.take()
        assertEquals(0.0, string.pull!!, 0.0)
        string.move(0.7)
        assertEquals(0.7, string.pull!!, 0.0)
        string.lift()
        assertNull(string.pull)
        assertEquals(listOf(0.7), shots)
    }

    @Test fun itStaysBetweenRestAndFull() {
        string.take()
        string.move(-0.4)
        assertEquals(0.0, string.pull!!, 0.0)
        string.move(3.0)
        assertEquals(1.0, string.pull!!, 0.0)
    }

    @Test fun ticksGetStrongerAsItTightensAndStopWhileItIsHeldStill() {
        string.take()
        for (i in 0..100) string.move(i / 100.0)
        assertEquals((1..BowString.TICKS).toList(), ticks)
        repeat(50) { string.move(1.0) }
        assertEquals(BowString.TICKS, ticks.size)
    }

    @Test fun aFingerThatTremblesOnAStepDoesNotTickAgain() {
        string.take()
        for (step in listOf(0.5, 1.0)) {
            string.move(step)
            val before = ticks.size
            repeat(20) { string.move(step - 0.01); string.move(step) }
            assertEquals(before, ticks.size)
        }
    }

    @Test fun goingBackAndForthTicksAgainOnlyOnTheWayBack() {
        string.take()
        string.move(0.5)
        val before = ticks.size
        string.move(0.3)
        assertEquals(before, ticks.size)
        string.move(0.5)
        assertTrue(ticks.size > before)
    }

    @Test fun aBrokenOffPullIsSentAsNoPullAtAll() {
        string.take()
        string.move(1.0)
        string.breakOff()
        assertEquals(listOf(0.0), shots)
        assertNull(string.pull)
    }

    @Test fun withoutAFingerThereIsNothingToMoveLiftOrBreakOff() {
        string.move(0.8)
        string.lift()
        string.breakOff()
        assertNull(string.pull)
        assertEquals(emptyList<Double>(), shots)
        assertEquals(emptyList<Int>(), ticks)
    }
}
