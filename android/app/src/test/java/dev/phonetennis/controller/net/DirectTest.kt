package dev.phonetennis.controller.net

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DirectTest {
    private fun c(address: String, more: String = "typ host generation 0") = "a=candidate:1 1 udp 2113937151 $address 5000 $more"

    @Test fun onlyAddressesAtHomeAreTold() {
        val kept = listOf("192.168.1.34", "10.0.0.7", "172.16.0.2", "172.31.255.1").map { c(it) }
        val gone = listOf(c("100.108.72.188"), c("8.8.8.8"), c("172.32.0.1"), c("2001:db8::1"), c("192.168.1.34", "typ srflx raddr 1.2.3.4 rport 9"), "a=candidate:1 1 tcp 1 192.168.1.1 9 typ host tcptype active")
        assertEquals((listOf("v=0") + kept + listOf("a=mid:0", "")).joinToString("\r\n"), homeOnly((listOf("v=0") + gone + kept + listOf("a=mid:0", "")).joinToString("\r\n")))
    }

    @Test fun aPageCannotSendThePhoneOutIntoTheInternet() {
        val offer = listOf("v=0", c("203.0.113.5"), c("3f2a.local"), c("192.168.1.14"), "a=mid:0").joinToString("\r\n")
        assertEquals(listOf("v=0", c("192.168.1.14"), "a=mid:0").joinToString("\r\n"), withoutStrangers(offer))
        assertEquals("the browser hides its address: it is learnt from its first packet", "v=0\r\na=mid:0", withoutStrangers("v=0\r\n${c("3f2a.local")}\r\na=mid:0"))
    }

    @Test fun aPhoneThatIsNotAtHomeHasNothingToSay() {
        assertNull(homeOnly("v=0\r\n" + c("100.1.2.3") + "\r\n"))
        assertNull(homeOnly("v=0\r\n"))
    }
}
