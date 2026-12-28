package dev.phonetennis.controller.ui

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TableWordsTest {
    private val shared = Json.parseToJsonElement(File(System.getProperty("fixtures"), "table-words.json").readText()).jsonObject

    @Test fun `has every word the laptop may send, in both languages`() {
        assertTrue(shared.size > 15)
        for ((key, both) in shared) {
            val (en, id) = both.jsonArray.map { it.jsonPrimitive.content }
            assertEquals(key, en, tell(key, emptyMap(), indonesian = false))
            assertEquals(key, id, tell(key, emptyMap(), indonesian = true))
        }
    }

    @Test fun `a word it does not know is no word`() = assertNull(tell("something new", emptyMap(), false))

    @Test fun `parts are put in, numbers the way of the language, and a part that is a word as that word`() {
        val words = mapOf("x" to ("{n} for {i}, {other}" to "{n} untuk {i}, {other}"), "saw" to ("Saw" to "Gergaji"))
        val parts = mapOf("n" to JsonPrimitive(1250), "i" to JsonPrimitive("saw"))
        assertEquals("1,250 for Saw, {other}", tell("x", parts, false, words))
        assertEquals("1.250 untuk Gergaji, {other}", tell("x", parts, true, words))
        assertEquals("7 for Budi, {other}", tell("x", mapOf("n" to JsonPrimitive(7), "i" to JsonPrimitive("Budi")), false, words))
    }

    @Test fun `the first language is that of the phone`() {
        assertTrue(speaksIndonesian("id") && speaksIndonesian("in")) // Java's old name for it
        assertTrue(!speaksIndonesian("en") && !speaksIndonesian("it"))
    }
}
