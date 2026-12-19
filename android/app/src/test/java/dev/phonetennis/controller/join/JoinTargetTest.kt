package dev.phonetennis.controller.join

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class JoinTargetTest {
    @Test
    fun httpLink() {
        assertEquals(
            JoinTarget("192.168.1.20", 5173, "ABCD"),
            parseJoinLink("http://192.168.1.20:5173/join?room=ABCD"),
        )
    }

    @Test
    fun httpLinkWithoutPortDefaultsTo80() {
        assertEquals(
            JoinTarget("192.168.1.20", 80, "ABCD"),
            parseJoinLink("http://192.168.1.20/join?room=ABCD"),
        )
    }

    @Test
    fun customSchemeLinkUppercasesRoom() {
        assertEquals(
            JoinTarget("10.0.0.5", 5173, "ABCD"),
            parseJoinLink("phonetennis://join?host=10.0.0.5&port=5173&room=abcd"),
        )
    }

    @Test
    fun badLinksRejected() {
        val bad = listOf(
            "https://192.168.1.20:5173/join?room=ABCD",
            "http://192.168.1.20:0/join?room=ABCD",
            "http://192.168.1.20:70000/join?room=ABCD",
            "http://example.com:5173/other",
            "http://192.168.1.20:5173/join?room=ABC",
            "phonetennis://join?host=10.0.0.5&port=0&room=ABCD",
            "hello",
            "http://1.2.3.4:5173/join?room=%ZZ",
            "http://1.2.3.4:5173/join?room=%",
            "phonetennis://join?host=1.2.3.4&port=5173&room=%E0%A4%A",
        )
        for (s in bad) assertNull(s, parseJoinLink(s))
    }

    @Test
    fun addresses() {
        assertEquals("192.168.1.20" to 5173, parseAddress(" 192.168.1.20:5173 "))
        assertEquals("laptop.local" to 5173, parseAddress("laptop.local:5173"))
        assertNull(parseAddress("192.168.1.20"))
        assertNull(parseAddress("192.168.1.20:0"))
        assertNull(parseAddress("192.168.1.20:65536"))
        assertNull(parseAddress("bad host:5173"))
    }

    @Test
    fun room() {
        assertEquals("ABCD", normalizeRoom(" abcd "))
        assertNull(normalizeRoom("ABC"))
        assertNull(normalizeRoom("AB1D"))
    }
}
