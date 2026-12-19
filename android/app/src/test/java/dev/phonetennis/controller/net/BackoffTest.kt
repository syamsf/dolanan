package dev.phonetennis.controller.net

import org.junit.Assert.assertEquals
import org.junit.Test

class BackoffTest {
    @Test
    fun delays() {
        assertEquals(1000L, reconnectDelayMs(0))
        assertEquals(1000L, reconnectDelayMs(9_999))
        assertEquals(3000L, reconnectDelayMs(10_000))
        assertEquals(3000L, reconnectDelayMs(60_000))
    }
}
