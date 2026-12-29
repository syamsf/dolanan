package dev.phonetennis.controller.ui

import dev.phonetennis.controller.protocol.Items
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ItemWordsTest {
    @Test fun `every sentence is there twice`() {
        for ((key, both) in ITEM_WORDS) assertTrue(key, both.first.isNotBlank() && both.second.isNotBlank())
        assertEquals("only these are called the same", listOf("meteor", "dropping"), ITEM_WORDS.filterValues { it.first == it.second }.keys.toList())
    }

    @Test fun `they are called as on the big screen`() {
        val page = File("../../src/core/words.ts").readText()
        assertTrue("fullPower: ['${ITEM_WORDS.getValue("full").first}', '${ITEM_WORDS.getValue("full").second}']" in page)
        for (key in listOf("fire", "wind", "twin", "glue", "meteor", "storm", "trap", "mirage")) {
            val (en, id) = ITEM_WORDS.getValue(key)
            assertTrue(key, "  $key: ['$en', '$id']," in page)
        }
    }

    @Test fun `one item, two, and a mix`() {
        assertEquals("Belum ada item", itemsName(Items(), true))
        assertEquals("Glue", itemsName(Items(listOf("glue")), false))
        assertEquals("Fire + Wind", itemsName(Items(listOf("fire", "wind")), false))
        assertEquals("Jebakan", itemsName(Items(listOf("fire", "glue"), mix = "trap"), true))
    }
}
