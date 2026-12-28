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

    @Test fun `the hand goes on from where it was, wherever the finger comes down`() {
        strip.drag(0.5); strip.tick(0.0)
        strip.drag(-0.2); strip.tick(100.0)
        strip.drag(9.0); strip.tick(200.0)
        strip.drag(-0.5); strip.tick(300.0)
        assertEquals(listOf(0.5, 0.3, 1.0, 0.5), sent.map { Math.round(it.second * 1000) / 1000.0 })
        assertEquals(0.5, strip.at, 1e-9)
    }

    @Test fun `another movement begins in the middle, and says so if the hand was elsewhere`() {
        strip.drag(0.8); strip.tick(0.0)
        strip.drag(0.1)
        strip.middle(); strip.tick(100.0)
        assertEquals(listOf(0.8, 0.0), sent.map { it.second })
        assertEquals(0.0, strip.at, 0.0)
    }

    @Test fun `a strip that comes up says nothing before it is moved`() {
        strip.middle(); strip.tick(0.0)
        strip.drag(-0.5); strip.tick(20.0); strip.letGo()
        for (ms in 40..600 step 16) strip.tick(ms.toDouble())
        val n = sent.size
        strip.middle(); strip.tick(700.0)
        assertEquals(n, sent.size)
    }

    @Test fun `let go of, the hand goes back to the middle, not so fast that it would count as a stroke`() {
        strip.drag(-1.0); strip.tick(0.0)
        strip.letGo()
        for (ms in 16..600 step 16) strip.tick(ms.toDouble())
        assertEquals(0.0, sent.last().second, 1e-9)
        assertEquals(0.0, strip.at, 1e-9)
        for ((a, b) in sent.zipWithNext()) assertTrue("${a.second} to ${b.second}", b.second > a.second && (b.second - a.second) / (b.first - a.first) * 1000 <= 3.01)
        val n = sent.size
        strip.tick(700.0)
        assertEquals("then it is quiet", n, sent.size)
    }

    @Test fun `a second swipe down goes down again`() {
        strip.drag(-1.0); strip.tick(0.0); strip.letGo()
        for (ms in 16..400 step 16) strip.tick(ms.toDouble())
        strip.drag(-0.8); strip.tick(420.0)
        assertEquals(-0.8, sent.last().second, 1e-9)
        strip.tick(900.0)
        assertEquals("the finger holds it", -0.8, strip.at, 1e-9)
    }
}
