package dev.phonetennis.controller.ui

import java.io.File
import dev.phonetennis.controller.protocol.Dare
import dev.phonetennis.controller.protocol.Item
import dev.phonetennis.controller.protocol.Known
import dev.phonetennis.controller.protocol.Move
import dev.phonetennis.controller.protocol.Say
import dev.phonetennis.controller.protocol.Table
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.JsonPrimitive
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
            val triggers = if (l.triggersInARow == 2) l.triggerHigh else 2 * l.triggerHigh + l.gap
            assertTrue("$at: the triggers are in their place", triggers <= l.foot + 0.01f)
            assertTrue("$at: room to say what a thing does", l.foot >= 150f)
        }
    }

    @Test fun `with three and four, up to twelve things and all triggers are whole on the screen, large enough for a finger`() {
        for ((w, h) in screens) for (n in 0..12) for (aims in 2..4) {
            val at = "$n things and $aims triggers on $w x $h"
            val l = tableLayout(n, w, h, players = 4, aims = aims)
            if (n > 0) assertTrue("$at: a thing is ${l.thingWide} x ${l.thingHigh}", l.thingWide >= 48f && l.thingHigh >= 48f)
            assertTrue("$at: a trigger is ${l.triggerWide} x ${l.triggerHigh}", l.triggerHigh >= 84f && l.triggerWide >= 96f)
            assertTrue("$at: ${l.high} high", l.high <= h + 0.01f)
            val rows = (aims + l.triggersInARow - 1) / l.triggersInARow
            assertTrue("$at: the triggers are in their place", rows * l.triggerHigh + (rows - 1) * l.gap <= l.foot + 0.01f)
            assertTrue("$at: beside each other", l.triggersInARow * l.triggerWide + (l.triggersInARow - 1) * l.gap + 2 * l.edge <= w + 0.01f)
            assertTrue("$at: room to say what a thing does", l.foot - openHigh(l.gap, false) >= 48f)
        }
    }

    @Test fun `for two nothing is different`() {
        for ((w, h) in screens) for (n in 0..20) {
            val (a, b) = tableLayout(n, w, h) to tableLayout(n, w, h, players = 2, aims = 2)
            assertEquals(listOf(a.foot, a.triggerWide, a.triggerHigh, a.high), listOf(b.foot, b.triggerWide, b.triggerHigh, b.high))
        }
    }

    @Test fun `up to eight have names, four in a row, and from nine on only pictures, five in a row`() {
        for ((w, h) in screens) {
            for (n in 0..8) assertEquals(4 to true, tableLayout(n, w, h).let { it.inARow to it.named })
            for (n in 9..20) assertEquals(5 to false, tableLayout(n, w, h).let { it.inARow to it.named })
        }
    }

    @Test fun `the stall is whole on the screen, with room for a finger on everything`() {
        for ((w, h) in screens) for (goods in 2..6) for (own in 0..5) {
            val at = "$goods for sale and $own charms on $w x $h"
            val l = stallLayout(goods, own, w, h)
            assertTrue("$at: all of them are there", l.inARow * l.rows >= goods)
            assertTrue("$at: a good is ${l.goodWide} x ${l.goodHigh}", l.goodWide >= 48f && l.goodHigh >= 48f)
            if (own > 0) assertTrue("$at: a charm is ${l.ownHigh} high", l.ownHigh >= 48f)
            assertTrue("$at: ${l.inARow} beside each other", l.inARow * l.goodWide + (l.inARow - 1) * l.gap + 2 * l.edge <= w + 0.01f)
            assertTrue("$at: 5 charms beside each other", l.ownWide >= 48f && 5 * l.ownWide + 4 * l.gap + 2 * l.edge <= w + 0.01f)
            assertTrue("$at: ${l.high} high", l.high <= h + 0.01f)
            assertTrue("$at: room for what a thing does and its button: ${l.foot}", l.foot >= 140f)
            assertTrue("$at: Buy and Back to the table are apart", l.apart >= 12f)
            assertTrue("$at: buttons", StallLayout.BUTTON >= 48f)
        }
    }

    private val words = Json.parseToJsonElement(File(System.getProperty("fixtures"), "table-words.json").readText()).jsonObject.keys

    @Test fun `every thing the laptop knows has an icon`() {
        val kinds = words.filter { "${it}_" in words && it != "lampGood" && it != "bargain" && it !in SHELLS }
        assertEquals(22 + 15 + 3, kinds.size)
        val icon = { kind: String -> ICONS[kind] ?: CHARM_ICONS[kind] }
        for (kind in kinds) assertTrue(kind, icon(kind) != null)
        assertEquals(kinds.size, kinds.map { icon(it) }.distinct().size)
    }

    @Test fun `every movement has a picture`() {
        val parts = words.filter { it.startsWith("do_") && !it.endsWith("_touch") }.map { it.drop(3) }
        assertEquals(24, parts.size)
        val clips = parseGuide(File("src/main/res/raw/guide.json").readText()).clips
        for (part in parts) assertTrue(part, part in JOBS && part in clips)
    }

    @Test fun `a finger does what the phone cannot, or what this app does not know`() {
        val saw = Move("saw", 0.0, touch = false, back = true)
        assertTrue(!byFinger(saw, touchOnly = false, canAim = true))
        assertTrue(byFinger(saw.copy(touch = true), touchOnly = false, canAim = true))
        assertTrue(byFinger(saw, touchOnly = true, canAim = true))
        assertTrue(byFinger(saw, touchOnly = false, canAim = false))
        assertTrue(byFinger(saw.copy(job = "gong"), touchOnly = false, canAim = true))
        for (job in listOf("matches", "driver", "bag", "carbon", "chalk", "bell")) assertTrue(job, liesAcross(job))
        for (job in listOf("flame", "saw", "shaker", "spare", "oil", "dice", "chili", "mirror")) assertTrue(job, !liesAcross(job))
    }

    @Test fun `the shells up to the last one seen, each in its place`() {
        assertEquals(emptyList<String?>(), shellRow(emptyList()))
        assertEquals(listOf(null, "live", null, "blank"), shellRow(listOf(Known(4, "blank"), Known(2, "live"))))
    }

    @Test fun `every shell is told by its shape, not only by its colour`() {
        val all = listOf("live", "blank") + SHELLS + "gold"
        assertEquals(6, all.map { shellLook(it) }.distinct().size)
        assertEquals(6, all.map { shellLook(it).let { l -> l.rings to l.round } }.distinct().size)
        assertEquals(listOf("live", "live", "live", "blank", "blank", "blank"), listOf("live", "gold", "salt", "blank", "honey", "echo").map { shellLook(it).countsAs })
        assertEquals("one this app does not know", "blank", shellLook("pepper").countsAs)
    }

    @Test fun `what a thing does and what it costs to use it both have room`() {
        for ((w, h) in screens) for (n in 1..20) {
            val l = tableLayout(n, w, h)
            val text = l.foot - openHigh(l.gap, costsApart(l.foot, l.gap))
            assertTrue("$n things on $w x $h: $text for the text", text >= 50f)
        }
        assertTrue(costsApart(300f, 10f))
        assertTrue(!costsApart(160f, 6f))
    }

    @Test fun `after a night, after the seventh, and after the dawn`() {
        assertEquals("winNight" to "goOnNight", nextWords(null))
        assertEquals("winNight" to "goOnNight", nextWords("night"))
        assertEquals("winNight" to "goDawn", nextWords("dawn"))
        assertEquals("winDawn" to "takeSeat", nextWords("seat"))
        for (next in listOf(null, "dawn", "seat")) for (key in nextWords(next).toList()) assertTrue(key, tell(key, emptyMap(), true) != null)
    }

    @Test fun `what would break the dare`() {
        val self = Dare("self", taken = true)
        val bare = Dare("bare", taken = true)
        assertEquals(listOf(true, false, false), listOf(breaks(self, "other"), breaks(self, "self"), breaks(self, "use")))
        assertEquals(listOf(false, false, true), listOf(breaks(bare, "other"), breaks(bare, "self"), breaks(bare, "use")))
        for (d in listOf(null, Dare("self"), Dare("dance", taken = true))) for (act in listOf("other", "self", "use")) assertTrue("$d $act", !breaks(d, act))
    }

    @Test fun `the line above the things says what still goes, a dare and an echo`() {
        val t = table(null, what = "choose").copy(say = Say("yourTurn"))
        assertNull(stillGoes(t, false))
        assertEquals("Dare: no items", stillGoes(t.copy(dare = Dare("bare", taken = true)), false))
        assertEquals("Tantangan: tembak diri sendiri dulu Peluru berikutnya berlaku dan bernilai dua kali.", stillGoes(t.copy(dare = Dare("self", taken = true), echo = true), true))
        assertNull("it is only asked", stillGoes(t.copy(dare = Dare("bare")), false))
    }

    @Test fun `the one across has a name, or is Dalang`() {
        val alone = table(null, what = "choose").copy(aims = listOf(2, 0), lamps = listOf(listOf(1, 2), listOf(2, 2)))
        val friend = alone.copy(names = listOf("live"))
        assertEquals(listOf("You", "Dalang"), listOf(0, 1).map { lampsOf(alone, it, false) })
        assertEquals(listOf("Kamu", "live"), listOf(0, 1).map { lampsOf(friend, it, true) })
        assertEquals(listOf("Dalang", "Diri sendiri"), alone.aims.map { targetOf(alone, it, true) })
        assertEquals(listOf("live", "Yourself"), friend.aims.map { targetOf(friend, it, false) })
        assertEquals("live\u2019s turn.", tell("f_turn", mapOf("name" to JsonPrimitive("live")), false))
        assertEquals("Giliran 007.", tell("f_turn", mapOf("name" to JsonPrimitive("007")), true))
    }

    @Test fun `of several everyone has their own name, whoever is out`() {
        val t = table(null, what = "choose").copy(names = listOf("Ann", "saw", "Dedi"), who = listOf(0, 2, 3), aims = listOf(2, 3, 1), lamps = List(4) { listOf(1, 2) })
        assertEquals(listOf("You", "Ann", "saw", "Dedi"), (0..3).map { lampsOf(t, it, false) })
        assertEquals(listOf("saw", "Dedi", "Yourself"), t.aims.map { targetOf(t, it, false) })
        val whom = t.copy(`do` = "whom", aims = listOf(0, 3))
        assertEquals("nobody of these is oneself", listOf("Ann", "Dedi"), whom.aims.map { nameOf(whom, it, true) })
    }

    @Test fun `what may be taken lies under the name of whoever has it`() {
        val t = table(null, what = "take").copy(names = listOf("Ann", "Budi", "Cici"), who = listOf(0, 1, 3), others = listOf(Item(1, "tea", of = 2), Item(2, "saw", of = 0), Item(3, "bell", of = 2)))
        assertEquals(listOf(0 to "Ann", 2 to "Cici"), owners(t))
        assertEquals(listOf(1, 3), thingsOf(t, 2).map { it.id })
        assertEquals("the first of them, until one is picked", listOf(2), thingsOf(t, null).map { it.id })
        assertEquals("they have none any more", listOf(2), thingsOf(t, 1).map { it.id })
        val two = t.copy(names = listOf("Ann"), who = emptyList(), others = listOf(Item(1, "tea")))
        assertEquals(emptyList<Pair<Int, String>>() to 1, owners(two) to thingsOf(two, null).size)
    }

    @Test fun `whoever is out is told so, and what happens meanwhile`() {
        val t = table(null).copy(names = listOf("Ann", "Budi"), who = listOf(0, 1), lamps = listOf(listOf(0, 4), listOf(1, 4), listOf(2, 4)), out = true)
        assertEquals("You are out until the next round.", outOf(t, false))
        assertEquals("Babak ini untuk yang lain.", outOf(t.copy(lamps = listOf(listOf(0, 0), listOf(1, 4), listOf(2, 4))), true))
        assertNull(outOf(t.copy(out = false), false))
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

    @Test fun `what a copy by carbon told is shown too, but not all that a copied oil shows`() {
        val eye = Eye()
        assertNull(eye.sees(table("carbon")))
        assertEquals(Told("carbon", Known(2, "gold")), eye.sees(table("carbon", Known(2, "gold"))))
        assertNull(eye.sees(table(null)))
        assertNull(eye.sees(table("carbon")))
        assertNull(eye.sees(table("carbon", Known(1, "live"), Known(2, "blank"), Known(3, "blank"))))
        assertNull(eye.sees(table("carbon", Known(1, "live"), Known(2, "blank"), Known(3, "blank"))))
    }

    @Test fun `nothing is shown of a card that was put back, nor of a shell that moves up a place`() {
        val eye = Eye()
        eye.sees(table("card", Known(3, "live")))
        assertNull(eye.sees(table(null, Known(3, "live"), what = "choose")))
        assertNull(eye.sees(table("pump", Known(3, "live"))))
        assertNull(eye.sees(table(null, Known(2, "live"))))
    }
}
