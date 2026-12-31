package dev.phonetennis.controller.protocol

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ProtocolFixturesTest {
    private fun fixture(name: String): JsonObject =
        Json.parseToJsonElement(File(System.getProperty("fixtures"), name).readText()).jsonObject

    /** Normalises numbers so 2 and 2.0 compare equal. */
    private fun norm(e: JsonElement): Any? = when (e) {
        is JsonNull -> null
        is JsonObject -> e.mapValues { norm(it.value) }
        is JsonArray -> e.map { norm(it) }
        is JsonPrimitive -> if (e.isString) e.content else e.content.toDoubleOrNull() ?: e.content
    }

    @Test
    fun phoneToServerValidRoundTrip() {
        val valid = fixture("phone-to-server.json")["valid"]!!.jsonArray
        assertTrue(valid.isNotEmpty())
        for (entry in valid) {
            val name = entry.jsonObject["name"]!!.jsonPrimitive.content
            val json = entry.jsonObject["json"]!!
            val decoded = decodePhoneMsg(json.toString())
            assertNotNull("decode $name", decoded)
            val back = Json.parseToJsonElement(encode(decoded!!))
            assertEquals("round trip $name", norm(json), norm(back))
        }
    }

    @Test
    fun phoneToServerInvalidRejected() {
        for (entry in fixture("phone-to-server.json")["invalid"]!!.jsonArray) {
            val name = entry.jsonObject["name"]!!.jsonPrimitive.content
            val raw = entry.jsonObject["raw"]!!.jsonPrimitive.content
            assertNull("reject $name", decodePhoneMsg(raw))
        }
    }

    @Test
    fun serverToPhoneValidDecode() {
        val valid = fixture("server-to-phone.json")["valid"]!!.jsonArray
        assertTrue(valid.isNotEmpty())
        for (entry in valid) {
            val name = entry.jsonObject["name"]!!.jsonPrimitive.content
            assertNotNull("decode $name", decodeToPhone(entry.jsonObject["json"]!!.toString()))
        }
    }

    @Test
    fun serverToPhoneInvalidRejected() {
        for (entry in fixture("server-to-phone.json")["invalid"]!!.jsonArray) {
            val name = entry.jsonObject["name"]!!.jsonPrimitive.content
            val raw = entry.jsonObject["raw"]!!.jsonPrimitive.content
            assertNull("reject $name", decodeToPhone(raw))
        }
    }

    @Test
    fun outdatedErrorCarriesVersion() {
        assertEquals(
            ToPhone.Error("outdated", 2),
            decodeToPhone("""{"type":"error","reason":"outdated","v":2}"""),
        )
    }

    @Test
    fun newFieldsAreOptionalAndUnknownKindsKeepTheHit() {
        assertEquals(ToPhone.Hit("good", null), decodeToPhone("""{"type":"hit","quality":"good"}"""))
        assertEquals(ToPhone.Hit("good", "smash"), decodeToPhone("""{"type":"hit","quality":"good","kind":"smash"}"""))
        assertEquals("volley", (decodeToPhone("""{"type":"hit","quality":"good","kind":"volley"}""") as ToPhone.Hit).kind)
    }

    @Test
    fun resultsAskOnlyWhenTheHostSaysSo() {
        val base = """"type":"state","screen":"results","slot":0,"team":0,"score":"11-7","prompt":null,"banner":null,"debug":false"""
        assertNull((decodeToPhone("{$base}") as ToPhone.State).ask)
        assertEquals(true, (decodeToPhone("{$base,\"ask\":true}") as ToPhone.State).ask)
    }

    @Test
    fun theBowIsOptionalAndSaysWhatThisPhoneIsFor() {
        val base = """"type":"state","screen":"match","slot":0,"team":null,"score":"9","prompt":null,"banner":null,"debug":false"""
        assertNull((decodeToPhone("{$base}") as ToPhone.State).bow)
        assertEquals("shoot", (decodeToPhone("{$base,\"bow\":\"shoot\"}") as ToPhone.State).bow)
    }

    /** The one with this name in the shared list of what a phone is sent. */
    private fun state(name: String): ToPhone.State =
        decodeToPhone(fixture("server-to-phone.json")["valid"]!!.jsonArray.first { it.jsonObject["name"]!!.jsonPrimitive.content == name }.jsonObject["json"]!!.toString()) as ToPhone.State

    @Test
    fun aTableIsReadWhole() {
        val choose = state("state of a table, choose").table!!
        assertEquals("choose", choose.`do`)
        assertEquals(listOf(listOf(3, 3), listOf(2, 3)), choose.lamps)
        assertEquals(listOf(Item(1, "saw"), Item(4, "saw", "sawn_already")), choose.items)
        assertEquals(listOf(2, 0), choose.aims)
        assertEquals("yourTurn", choose.say!!.key)
        assertNull(choose.move)
        assertEquals(Move("saw", 0.45, touch = true, back = true), state("state of a table, move").table!!.move)
        assertEquals(mapOf("n" to JsonPrimitive(3), "i" to JsonPrimitive("saw")), state("state of a table, watch").table!!.say!!.parts)
        assertNull(state("state of a table, choose").sword)
        assertEquals(listOf("Hold it like a paddle.", "Pegang seperti bet."), state("state of a game of quick moves").how)
        assertNull(state("state of a sword, fight").how)
        assertEquals(emptyList<Known>(), choose.known)
        assertNull(choose.full)
    }

    @Test
    fun whatAGloveMayTakeAndWhatWasSeenIsRead() {
        val take = state("state of a table, take").table!!
        assertEquals("take", take.`do`)
        assertEquals(listOf(Item(11, "saw"), Item(14, "tea")), take.others)
        assertEquals(9, take.left)
        val seen = state("state of a table, what was seen").table!!
        assertEquals(listOf(Known(1, "live"), Known(4, "blank")), seen.known)
        assertEquals(listOf(14, 20), seen.full)
        assertEquals(emptyList<Item>(), seen.others)
        assertNull(seen.left)
    }

    @Test
    fun whatAThingAsksAndWhatWaitsIsRead() {
        val kind = state("state of a table, live or blank").table!!
        assertEquals("kind" to "chalk", kind.`do` to kind.about)
        assertNull(kind.lies)
        assertEquals(false, kind.blind)
        val thing = state("state of a table, which goes").table!!
        assertEquals("thing" to listOf(Item(9, "saw")), thing.`do` to thing.others)
        assertNull(thing.left)
        val waits = state("state of a table, what waits, and burning eyes").table!!
        assertEquals(Lies("mirror", doll = true), waits.lies)
        assertEquals(true, waits.blind)
    }

    @Test
    fun aDareABargainAndAnEchoAreRead() {
        val asked = state("state of a table, dare").table!!
        assertEquals("dare" to Dare("self"), asked.`do` to asked.dare)
        val taken = state("state of a table, dare taken, after an echo, gold and salt seen").table!!
        assertEquals(Dare("bare", taken = true) to true, taken.dare to taken.echo)
        assertEquals(listOf(Known(1, "gold"), Known(3, "salt")), taken.known)
        assertEquals("bargain" to Bargain("gerhana"), state("state of a table, bargain").table!!.let { it.`do` to it.bargain })
        assertNull(asked.bargain)
        assertEquals(false, asked.echo)
    }

    @Test
    fun whoSitsAcrossIsRead() {
        val friend = state("state of a table, against a friend").table!!
        assertEquals(listOf("Budi"), friend.names)
        assertEquals(emptyList<String>(), state("state of a table, dare").table!!.names)
        assertEquals("only with more than one of them", emptyList<Int>() to false, friend.who to friend.out)
    }

    @Test
    fun threeOthersAreRead() {
        val four = state("state of a table, four, choose").table!!
        assertEquals(listOf(0, 2, 3) to listOf(0, 2, 1), four.who to four.aims)
        val whom = state("state of a table, whom").table!!
        assertEquals(Triple("whom", "cuffs", listOf(0, 2)), Triple(whom.`do`, whom.about, whom.aims))
        assertEquals(listOf(0, 1), state("state of a table, what to take of whom").table!!.others.map { it.of })
        assertEquals(true, state("state of a table, out").table!!.out)
    }

    @Test
    fun theStallOfFriendsAndWhatOnlyThePhoneTellsAreRead() {
        val friends = state("state of a table, stall of friends").table!!
        val stall = friends.stall!!
        assertEquals(32, stall.left)
        assertEquals(true, stall.ready)
        assertEquals(6, stall.goods.size)
        assertEquals(1250L, friends.pot)
        val told = state("state of a table, told by the phone").table!!
        assertEquals(listOf(2, 4), told.told)
        assertEquals(350L, told.pot)
        // As the app before this one was told.
        val alone = state("state of a table, stall").table!!
        assertNull(alone.stall!!.left)
        assertEquals(false, alone.stall!!.ready)
        assertNull(alone.pot)
        assertNull(alone.told)
    }

    @Test
    fun aStallAQuestionAndAClockAreRead() {
        val stall = state("state of a table, stall").table!!.stall!!
        assertEquals(43_000_000_000, stall.points) // more than an Int holds
        assertEquals(100L, stall.fresh)
        assertEquals(Good(3, "charm", "kendang", 250, sold = false), stall.goods[0])
        assertEquals("no_points", stall.goods[2].no)
        assertEquals(listOf(Own("gong", 150), Own("cermin", 175), Own("sumur", 0, kept = true)), stall.own)
        assertEquals(Good(8, "shell", "salt", 100, sold = false), stall.goods[4])
        assertEquals(Ask(2, 1800, "dawn"), state("state of a table, ask").table!!.ask)
        assertEquals(Ask(2, 1800), state("state of a table, ask without what comes next").table!!.ask)
        assertEquals("tale" to Tale("s1"), state("state of a table, a line of the story").table!!.let { it.`do` to it.tale })
        assertEquals(Tale("s4", last = true), state("state of a table, the last line").table!!.tale)
        val clock = state("state of a table, clock").table!!
        assertEquals(7, clock.clock)
        assertNull(clock.stall)
        val over = state("state of a table, over")
        assertEquals("results", over.screen)
        assertEquals("endHome", over.table!!.say!!.key)
    }

    @Test
    fun malformedAndUnknownRejected() {
        assertNull(decodeToPhone("nope"))
        assertNull(decodeToPhone("""{"type":"bogus"}"""))
        assertNull(decodeToPhone("""{"type":"hit","quality":"great"}"""))
    }
}
