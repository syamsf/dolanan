package dev.phonetennis.controller.session

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class StripSenderTest {
    private val sent = mutableListOf<Pair<Double, Double>>()
    private val strip = StripSender { t, x -> sent += t to x }

    @Test fun `at most 60 a second, however often the finger is heard of`() {
        for (i in 0 until 1000) { strip.move(i / 1000.0); strip.tick(i.toDouble()) }
        assertTrue("${sent.size}", sent.size in 50..60)
    }

    @Test fun `the last place is always told`() {
        strip.move(0.1); strip.tick(0.0)
        strip.move(0.2); strip.tick(4.0)
        strip.tick(20.0)
        strip.tick(40.0)
        assertEquals(listOf(0.0 to 0.1, 20.0 to 0.2), sent)
    }

    @Test fun `stays on the strip`() {
        strip.move(1.7); strip.tick(0.0)
        strip.move(-3.0); strip.tick(100.0)
        strip.move(Double.NaN); strip.tick(200.0)
        assertEquals(listOf(1.0, -1.0), sent.map { it.second })
    }
}
