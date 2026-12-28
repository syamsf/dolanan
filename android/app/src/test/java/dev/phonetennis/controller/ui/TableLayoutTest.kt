package dev.phonetennis.controller.ui

import java.io.File
import dev.phonetennis.controller.protocol.Known
import dev.phonetennis.controller.protocol.Move
import dev.phonetennis.controller.protocol.Table
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TableLayoutTest {
    private val screens = listOf(320f to 568f, 360f to 640f, 412f to 915f)

    @Test fun `up to twenty things and both triggers are whole on the screen, large enough for a finger`() {
        for ((w, h) in screens) for (n in 0..20) {
            val at = "$n things on $w x $h"
            val l = tableLayout(n, w, h)
            assertTrue(at, l.inARow * l.rows >= n)
            if (n > 0) assertTrue("$at: a thing is ${l.thingWide} x ${l.thingHigh}", l.thingWide >= 48f && l.thingHigh >= 48f)
            assertTrue("$at: a trigger is ${l.triggerWide} x ${l.triggerHigh}", l.triggerHigh >= 96f && l.triggerWide >= 96f)
            assertTrue("$at: ${l.high} high", l.high <= h + 0.01f)
            assertTrue(at, l.inARow * l.thingWide + (l.inARow - 1) * l.gap + 2 * l.edge <= w + 0.01f)
            val triggers = if (l.aside) l.triggerHigh else 2 * l.triggerHigh + l.gap
            assertTrue("$at: the triggers are in their place", triggers <= l.foot + 0.01f)
            assertTrue("$at: room to say what a thing does", l.foot >= 150f)
        }
    }

    @Test fun `up to eight have names, four in a row, and from nine on only pictures, five in a row`() {
        for ((w, h) in screens) {
            for (n in 0..8) assertEquals(4 to true, tableLayout(n, w, h).let { it.inARow to it.named })
            for (n in 9..20) assertEquals(5 to false, tableLayout(n, w, h).let { it.inARow to it.named })
        }
    }

    @Test fun `the stall is whole on the screen, with room for a finger on everything`() {
        for ((w, h) in screens) for (goods in 2..5) for (own in 0..5) {
            val at = "$goods for sale and $own charms on $w x $h"
            val l = stallLayout(own, w, h)
            assertTrue("$at: a good is ${l.goodWide} x ${l.goodHigh}", l.goodWide >= 48f && l.goodHigh >= 48f)
            if (own > 0) assertTrue("$at: a charm is ${l.ownHigh} high", l.ownHigh >= 48f)
            assertTrue("$at: 5 beside each other", 5 * l.goodWide + 4 * l.gap + 2 * l.edge <= w + 0.01f)
            assertTrue("$at: ${l.high} high", l.high <= h + 0.01f)
            assertTrue("$at: room for what a thing does and its button: ${l.foot}", l.foot >= 140f)
            assertTrue("$at: Buy and Back to the table are apart", l.apart >= 12f)
            assertTrue("$at: buttons", StallLayout.BUTTON >= 48f)
        }
    }

    private val words = Json.parseToJsonElement(File(System.getProperty("fixtures"), "table-words.json").readText()).jsonObject.keys

    @Test fun `every thing the laptop knows has an icon`() {
        val kinds = words.filter { "${it}_" in words && it != "lampGood" }
        assertEquals(21 + 15, kinds.size)
        val icon = { kind: String -> ICONS[kind] ?: CHARM_ICONS[kind] }
        for (kind in kinds) assertTrue(kind, icon(kind) != null)
        assertEquals(kinds.size, kinds.map { icon(it) }.distinct().size)
    }

    @Test fun `every movement has a picture`() {
        val parts = words.filter { it.startsWith("do_") && !it.endsWith("_touch") }.map { it.drop(3) }
        assertEquals(23, parts.size)
        val clips = parseGuide(File("src/main/res/raw/guide.json").readText()).clips
        for (part in parts) assertTrue(part, part in JOBS && part in clips)
    }

    @Test fun `a finger does what the phone cannot, or what this app does not know`() {
        val saw = Move("saw", 0.0, touch = false, back = true)
        assertTrue(!byFinger(saw, touchOnly = false, canAim = true))
        assertTrue(byFinger(saw.copy(touch = true), touchOnly = false, canAim = true))
        assertTrue(byFinger(saw, touchOnly = true, canAim = true))
        assertTrue(byFinger(saw, touchOnly = false, canAim = false))
        assertTrue(byFinger(saw.copy(job = "bell"), touchOnly = false, canAim = true))
        for (job in listOf("matches", "driver", "bag", "carbon", "chalk")) assertTrue(job, liesAcross(job))
        for (job in listOf("flame", "saw", "shaker", "spare", "oil", "dice", "chili", "mirror")) assertTrue(job, !liesAcross(job))
    }

    @Test fun `the shells up to the last one seen, each in its place`() {
        assertEquals(emptyList<String?>(), shellRow(emptyList()))
        assertEquals(listOf(null, "live", null, "blank"), shellRow(listOf(Known(4, "blank"), Known(2, "live"))))
    }

    private fun table(job: String?, vararg known: Known, what: String = if (job == null) "watch" else "move") =
        Table(what, emptyList(), emptyList(), emptyList(), job?.let { Move(it, 0.0, touch = false, back = true) }, known = known.toList())

    @Test fun `what a card or a glass told is shown once, also while the hand still holds it`() {
        val eye = Eye()
        val old = Known(1, "live")
        val new = Known(3, "blank")
        assertNull(eye.sees(table(null, old)))
        assertNull(eye.sees(table("card", old)))
        assertEquals(Told("card", new), eye.sees(table("card", old, new)))
        assertNull(eye.sees(table("card", old, new)))
        assertNull(eye.sees(table(null, old, new)))
        assertNull(eye.sees(table("magnifier")))
        assertEquals(Told("magnifier", old), eye.sees(table(null, old)))
    }

    @Test fun `what the dice told is shown too`() {
        val eye = Eye()
        assertNull(eye.sees(table("dice")))
        assertEquals(Told("dice", Known(3, "live")), eye.sees(table("dice", Known(3, "live"))))
    }

    @Test fun `nothing is shown of a card that was put back, nor of a shell that moves up a place`() {
        val eye = Eye()
        eye.sees(table("card", Known(3, "live")))
        assertNull(eye.sees(table(null, Known(3, "live"), what = "choose")))
        assertNull(eye.sees(table("pump", Known(3, "live"))))
        assertNull(eye.sees(table(null, Known(2, "live"))))
    }
}
