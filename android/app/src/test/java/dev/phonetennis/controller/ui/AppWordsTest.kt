package dev.phonetennis.controller.ui

import dev.phonetennis.controller.session.Said
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AppWordsTest {
    private val hole = Regex("""\{(\w+)\}""")
    private val source = File("src/main/java/dev/phonetennis/controller")

    /** The files that speak both languages; the screens of the other sports are still in English. */
    private val files = listOf(
        "ui/JoinScreen.kt", "ui/WaitingScreen.kt", "ui/SetupScreen.kt", "ui/ResultsScreen.kt", "ui/FatalScreen.kt", "ui/Theme.kt", "ui/BowlScreen.kt", "ui/BowScreen.kt", "ui/MoveScreen.kt", "ui/PadView.kt",
        "MainActivity.kt", "AppViewModel.kt", "session/PhoneSession.kt", "session/Guards.kt",
    ).associateWith { File(source, it).readText() }

    @Test fun `every sentence is there twice, with the same parts`() {
        for ((key, both) in APP_WORDS) {
            val (en, id) = both
            assertTrue(key, en.isNotBlank() && id.isNotBlank())
            assertEquals(key, hole.findAll(en).map { it.value }.toSet(), hole.findAll(id).map { it.value }.toSet())
        }
    }

    @Test fun `what the screens say is known, and nothing is there for nobody`() {
        val said = files.values.flatMap { text -> Regex("""(?:word|Said|fail|fatalLocked)\(\s*(?:if \(.*?\) )?"(\w+)"(?:\s*else "(\w+)")?""").findAll(text).flatMap { it.groupValues.drop(1) }.filter { it.isNotEmpty() } }.toSet()
        for (key in said) assertTrue(key, key in APP_WORDS)
        val own = File(source, "ui/AppWords.kt").readText()
        for (key in APP_WORDS.keys) assertTrue("nobody says $key", files.values.any { "\"$key\"" in it } || "word(\"$key\")" in own)
    }

    @Test fun `no sentence stands in the screens themselves`() {
        val quoted = Regex(""""(?:[^"\\\n]|\\.)*"""")
        for ((name, file) in files) {
            val code = file.lines().filterNot { it.trimStart().startsWith("//") || it.trimStart().startsWith("*") || it.trimStart().startsWith("/**") || "Log." in it }.joinToString("\n")
            assertEquals(name, emptyList<String>(), quoted.findAll(code).map { it.value }.filter { Regex("[a-z] [a-z]") in it }.toList())
            assertEquals(name, emptyList<String>(), Regex("""Text\("[^"]*[a-z][^"]*"""").findAll(code).map { it.value }.filterNot { "Dolanan" in it }.toList())
        }
    }

    @Test fun `is told in the language of the phone, with its parts`() {
        val said = Said("noLaptop", mapOf("address" to "10.0.0.7:5199"))
        val (en, id) = said.told(indonesian = false) to said.told(indonesian = true)
        assertTrue(en, en.startsWith("Can't reach the laptop at 10.0.0.7:5199."))
        assertTrue(id, "10.0.0.7:5199" in id)
        assertNotEquals(en, id)
        assertEquals("Player 2", Said("player", mapOf("n" to "2")).told(false))
        assertEquals("Pemain 2", Said("player", mapOf("n" to "2")).told(true))
    }

    @Test fun `the language can be changed before joining, and at the table`() {
        assertTrue("setIndonesian" in files.getValue("ui/JoinScreen.kt"))
        assertTrue("setIndonesian" in File(source, "ui/TableScreen.kt").readText())
    }
}
