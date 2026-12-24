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

    private val key = "abcDEF_-0123456789012345"

    @Test
    fun linksOverTheInternet() {
        val t = JoinTarget("a-b-c.trycloudflare.com", 443, "ABCD", key)
        assertEquals(t, parseJoinLink("https://a-b-c.trycloudflare.com/join?room=ABCD&key=$key"))
        assertEquals(t, parseJoinLink("phonetennis://online?host=a-b-c.trycloudflare.com&port=443&room=ABCD&key=$key"))
        assertEquals("wss://a-b-c.trycloudflare.com:443/ws?key=$key", t.socketUrl)
        assertEquals("ws://10.0.0.5:5173/ws", JoinTarget("10.0.0.5", 5173, "ABCD").socketUrl)
    }

    @Test
    fun badLinksRejected() {
        val bad = listOf(
            "https://192.168.1.20:5173/join?room=ABCD",
            "phonetennis://online?host=a..b&port=443&room=ABCD&key=$key",
            "phonetennis://join?host=..&port=5173&room=ABCD",
            "phonetennis://join?host=${"a".repeat(64)}.com&port=5173&room=ABCD",
            "https://a.trycloudflare.com/join?room=ABCD&key=short",
            "https://a.trycloudflare.com/join?room=ABCD&key=abcDEF%260123456789012345",
            "phonetennis://online?host=a.trycloudflare.com&port=443&room=ABCD",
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
