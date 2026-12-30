package dev.phonetennis.controller.ui

import androidx.compose.ui.graphics.Color
import dev.phonetennis.controller.protocol.Items
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ItemWordsTest {
    /** As the page has them. */
    private val mixes = Regex("type MixKind = (.+);").find(File("../../src/core/items.ts").readText())!!.groupValues[1].split(" | ").map { it.trim('\'') }
    private val kinds = Regex("ORDER: [^=]+= \\{ (.+) \\};").find(File("../../src/core/items.ts").readText())!!.groupValues[1].split(", ").map { it.substringBefore(":") }

    @Test fun `every sentence is there twice`() {
        for ((key, both) in ITEM_WORDS) assertTrue(key, both.first.isNotBlank() && both.second.isNotBlank())
        assertEquals("only these are called the same", listOf("meteor", "dropping"), ITEM_WORDS.filterValues { it.first == it.second }.keys.toList())
    }

    @Test fun `they are called as on the big screen`() {
        val page = File("../../src/core/words.ts").readText()
        assertTrue("fullPower: ['${ITEM_WORDS.getValue("full").first}', '${ITEM_WORDS.getValue("full").second}']" in page)
        for (key in kinds + mixes + (kinds + mixes).map { it + "Does" }) {
            val (en, id) = ITEM_WORDS.getValue(key)
            assertTrue(key, "  $key: ['$en', '$id']," in page)
        }
    }

    @Test fun `each item of the big screen is here, with the same icon`() {
        assertEquals(kinds.toSet(), ITEM_ICONS.keys)
        assertEquals(kinds.toSet(), ITEM_COLORS.keys)
        val css = File("../../src/host/style.css").readLines()
        for ((kind, parts) in ITEM_ICONS) {
            val theirs = Regex(" d='([^']+)'").findAll(css.single { it.startsWith(".item-$kind { --tint") }).map { it.groupValues[1] }.toList()
            assertEquals(kind, theirs, parts.map { it.path })
            val tint = Regex("--tint: #(\\w+);").find(css.single { it.startsWith(".item-$kind { --tint") })!!.groupValues[1]
            assertEquals(kind, Color(0xFF000000 or tint.toLong(16)), ITEM_COLORS[kind])
        }
    }

    @Test fun `it says what they do`() {
        assertEquals(null, itemsDo(Items(), true))
        assertEquals("Kok terbang jauh lebih cepat", itemsDo(Items(listOf("fire")), true))
        assertEquals("Fast, and their feet stick", itemsDo(Items(listOf("fire", "glue"), mix = "trap"), false))
        assertEquals("Both work at once", itemsDo(Items(listOf("fire", "wind")), false))
    }

    @Test fun `one item, two, and a mix`() {
        assertEquals("Belum ada item", itemsName(Items(), true))
        assertEquals("Glue", itemsName(Items(listOf("glue")), false))
        assertEquals("Fire + Wind", itemsName(Items(listOf("fire", "wind")), false))
        assertEquals("Jebakan", itemsName(Items(listOf("fire", "glue"), mix = "trap"), true))
    }
}
