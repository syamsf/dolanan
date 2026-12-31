package dev.phonetennis.controller.session

import dev.phonetennis.controller.protocol.PadButton
import org.junit.Assert.assertEquals
import org.junit.Test

class PadButtonsTest {
    private val said = mutableListOf<String>()
    private var felt = 0
    private val keys = PadButtons({ felt++ }) { said += it }
    private fun b(id: String, hold: Boolean = false) = PadButton(id, listOf(id, id), hold)

    @Test fun `a button says that it was pressed, and nothing when it is let go`() {
        keys.press(b("pass")); keys.release("pass"); keys.press(b("pass"))
        assertEquals(listOf("pass", "pass"), said)
        assertEquals(2, felt)
    }

    @Test fun `one to be held says both, each once`() {
        keys.press(b("shot", true)); keys.press(b("shot", true)); keys.release("shot"); keys.release("shot")
        assertEquals(listOf("shot:down", "shot:up"), said)
    }

    @Test fun `one that goes away under the finger is let go`() {
        keys.press(b("shot", true))
        keys.shown(listOf(b("shot", true), b("pass")))
        assertEquals(listOf("shot:down"), said)
        keys.shown(listOf(b("steal"), b("pass")))
        keys.release("shot")
        assertEquals(listOf("shot:down", "shot:up"), said)
    }

    @Test fun `with all of them gone nothing is held any more`() {
        keys.press(b("a", true)); keys.press(b("b", true))
        keys.shown(emptyList())
        assertEquals(listOf("a:down", "b:down", "a:up", "b:up"), said)
    }
}
