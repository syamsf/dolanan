package dev.phonetennis.controller.haptics

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HapticsPatternTest {
    @Test fun ordinaryHitsGoByQuality() {
        assertEquals(listOf(0L, 60L), patternFor("perfect", null).timings)
        assertEquals(listOf(0L, 35L), patternFor("good", null).timings)
        assertEquals(listOf(0L, 15L, 60L, 15L), patternFor("weak", null).timings)
    }

    @Test fun eachSpecialHitFeelsDifferent() {
        assertEquals(Buzz(listOf(0, 90), 255), patternFor("perfect", "smash"))
        assertEquals(listOf(0L, 40L, 50L, 60L), patternFor("good", "save").timings)
        assertEquals(listOf(0L, 12L, 40L, 12L, 40L, 12L), patternFor("weak", "offBalance").timings)
        assertEquals(listOf(0L, 20L), patternFor("good", "drop").timings)
    }

    @Test fun aStrikeIsTheStrongestAndLongest() {
        val strike = patternFor("perfect", "strike")
        val pins = patternFor("good", "pins")
        assertEquals(255, strike.strength)
        assertEquals(listOf(0L, 80L), pins.timings)
        fun on(b: Buzz) = b.timings.filterIndexed { i, _ -> i % 2 == 1 }.sum()
        for (kind in listOf("smash", "save", "drop", "pins", null)) assertTrue("$kind", on(strike) > on(patternFor("perfect", kind)))
    }

    @Test fun anArrowIsFeltByItsRingAndATenIsItsOwn() {
        val (weak, good, best) = listOf("weak", "good", "perfect").map { patternFor(it, "arrow") }
        assertTrue(weak.strength < good.strength && good.strength < best.strength)
        assertTrue(weak.timings[1] < good.timings[1] && good.timings[1] < best.timings[1])
        assertTrue(patternFor("perfect", "ten").timings.size > best.timings.size)
    }

    @Test fun whatASwordDoesIsToldApart() {
        val all = listOf("cut", "struck", "block", "blocked", "splash").map { patternFor("good", it) }
        fun on(b: Buzz) = b.timings.filterIndexed { i, _ -> i % 2 == 1 }.sum()
        assertEquals(all.size, all.map { it.timings }.toSet().size)
        val (_, struck, block, blocked) = all
        assertTrue(on(struck) > 3 * on(block) && on(struck) > 3 * on(blocked)) // being hit is never taken for a block
        assertTrue(blocked.timings.size == 2 * block.timings.size)
        val (weak, good, best) = listOf("weak", "good", "perfect").map { patternFor(it, "cut") }
        assertTrue(weak.strength < good.strength && good.strength < best.strength)
        assertTrue(all.all { it.timings.sum() < 600 }) // the next one is soon
    }

    @Test fun atTheTableAHeartIsSoftAndABangIsTheStrongestOfAll() {
        assertNotEquals(patternFor("good", null), patternFor("good", "item"))
        val (beat, click, bang, tick) = listOf("beat", "click", "bang", "tick").map { patternFor("good", it) }
        assertEquals(4, beat.timings.size) // two thumps
        assertTrue(beat.strength in 1..120)
        assertEquals(listOf(0L, 15L), click.timings)
        assertEquals(Buzz(listOf(0, 400), 255), bang)
        assertEquals(listOf(0L, 12L), tick.timings)
    }

    @Test fun theStringTicksHarderAsItTightens() {
        val ticks = (1..8).map { tickFor(it, 8) }
        assertEquals(ticks.sortedBy { it.strength }, ticks)
        assertTrue(ticks.all { it.strength in 1..255 && it.timings.last() <= 30 })
    }

    @Test fun anUnknownKindFallsBackToTheQuality() = assertEquals(patternFor("good", null), patternFor("good", "volley"))

    @Test fun strengthIsOffInTheGapsAndOnInTheBuzzes() {
        val b = patternFor("good", "save")
        assertEquals(listOf(0, -1, 0, -1), b.amplitudes().toList())
        assertTrue(patternFor("perfect", "smash").amplitudes().toList() == listOf(0, 255))
    }
}
