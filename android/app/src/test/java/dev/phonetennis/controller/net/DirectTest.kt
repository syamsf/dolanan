package dev.phonetennis.controller.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DirectTest {
    private fun c(address: String, more: String = "typ host generation 0") = "a=candidate:1 1 udp 2113937151 $address 5000 $more"

    @Test fun onlyAddressesAtHomeAreTold() {
        val kept = listOf("192.168.1.34", "10.0.0.7", "172.16.0.2", "172.31.255.1").map { c(it) }
        val gone = listOf(c("100.108.72.188"), c("8.8.8.8"), c("172.32.0.1"), c("2001:db8::1"), c("192.168.1.34", "typ srflx raddr 1.2.3.4 rport 9"), "a=candidate:1 1 tcp 1 192.168.1.1 9 typ host tcptype active")
        assertEquals((listOf("v=0") + kept + listOf("a=mid:0", "")).joinToString("\r\n"), homeOnly((listOf("v=0") + gone + kept + listOf("a=mid:0", "")).joinToString("\r\n"), null))
    }

    @Test fun aPageCannotSendThePhoneOutIntoTheInternet() {
        val offer = listOf("v=0", c("203.0.113.5"), c("3f2a.local"), c("192.168.1.14"), "a=mid:0").joinToString("\r\n")
        assertEquals(listOf("v=0", c("192.168.1.14"), "a=mid:0").joinToString("\r\n"), withoutStrangers(offer, null))
        assertEquals("the browser hides its address: it is learnt from its first packet", "v=0\r\na=mid:0", withoutStrangers("v=0\r\n${c("3f2a.local")}\r\na=mid:0", null))
    }

    private val relay = "203.0.113.7"

    @Test fun ourRelayMayBeToldAndGoneTo() {
        val at = c(relay, "typ relay raddr 0.0.0.0 rport 0 generation 0")
        val others = listOf(c("203.0.113.70", "typ relay"), c("203a0b113c7", "typ relay"), c(relay), c(relay, "typ srflx"), c("8.8.8.8", "typ relay raddr $relay"))
        for (which in listOf<(String, String?) -> String?>(::homeOnly, ::withoutStrangers)) {
            assertEquals(listOf("v=0", at, "a=mid:0").joinToString("\r\n"), which((listOf("v=0", at) + others + "a=mid:0").joinToString("\r\n"), relay))
        }
        assertNull("not without one", homeOnly("v=0\r\n$at", null))
        assertEquals("v=0", withoutStrangers("v=0\r\n$at", null))
    }

    @Test fun anAnswerIsFullOnceItSaysAllTheWaysThatThereCanBe() {
        val (home, at) = c("192.168.1.34") to c(relay, "typ relay raddr 0.0.0.0 rport 0")
        assertEquals("Android has not told of any network yet", false, isFull(null, relay))
        assertEquals(false, isFull(null, null))
        assertEquals(true, isFull("v=0\r\n$home", null))
        assertEquals("the relay has not answered yet", false, isFull("v=0\r\n$home", relay))
        assertEquals(true, isFull("v=0\r\n$home\r\n$at", relay))
        assertEquals("on mobile data", true, isFull("v=0\r\n$at", relay))
    }

    @Test fun theInternetAddressIsNotSaidOverTheListEither() {
        val said = listOf("v=0", "m=application 40123 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 198.51.100.9", c("192.168.1.5"), "").joinToString("\r\n")
        val clean = listOf("v=0", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0", c("192.168.1.5"), "").joinToString("\r\n")
        assertEquals(clean, homeOnly(said, null))
        assertEquals(clean, withoutStrangers(said, relay))
        assertEquals(clean, homeOnly(said.replace("IP4 198.51.100.9", "IP6 2001:db8::1"), relay))
    }

    @Test fun itsEndAtTheRelayDoesNotSayFromWhereItIsHeld() {
        assertEquals(c(relay, "typ relay raddr 0.0.0.0 rport 0 generation 0"), homeOnly(c(relay, "typ relay raddr 198.51.100.9 rport 40123 generation 0"), relay))
    }

    @Test fun aPhoneThatIsNotAtHomeHasNothingToSay() {
        assertNull(homeOnly("v=0\r\n" + c("100.1.2.3") + "\r\n", null))
        assertNull(homeOnly("v=0\r\n", null))
    }
}
