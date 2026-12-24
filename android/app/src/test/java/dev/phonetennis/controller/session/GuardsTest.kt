package dev.phonetennis.controller.session

import dev.phonetennis.controller.protocol.ToPhone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GuardsTest {
    private val state = ToPhone.State("match", 0, 0, "0-0", null, null, false)

    @Test fun dropAfterTossRearms() {
        val t = PromptTracker()
        assertTrue(t.shouldRearm(false)) // first sensor start
        assertFalse(t.shouldRearm(true)) // serve prompt appears; toss fires
        assertTrue(t.shouldRearm(false)) // dropped/paused: prompt cleared
        assertFalse(t.shouldRearm(true)) // serve again: armed
    }

    @Test fun unseenDropRearmsOnSensorRestart() {
        val t = PromptTracker()
        t.shouldRearm(false); t.shouldRearm(true)
        t.restart() // sensors off during reconnect, back with prompt still true
        assertTrue(t.shouldRearm(true))
        assertFalse(t.shouldRearm(true))
    }

    @Test fun recalibrationOnlyInWaiting() {
        assertTrue(calibrationActive(UiState.NeedsCalibration, false))
        assertTrue(calibrationActive(UiState.NeedsCalibration, true))
        assertTrue(calibrationActive(UiState.Waiting(null), true))
        assertFalse(calibrationActive(UiState.Waiting(null), false))
        assertFalse(calibrationActive(UiState.Match(state), true))
        assertFalse(calibrationActive(UiState.Reconnecting("10.0.0.5:5173", false), true))
        assertFalse(calibrationActive(UiState.Connecting, true))
    }

    @Test fun unreachableHintNamesTheAddressOnlyOnceUnreachable() {
        assertEquals(null, unreachableHint(UiState.Reconnecting("10.0.0.7:5199", unreachable = false)))
        val hint = unreachableHint(UiState.Reconnecting("10.0.0.7:5199", unreachable = true))!!
        assertTrue(hint.startsWith("Can't reach the laptop at 10.0.0.7:5199."))
        assertTrue(hint.contains("Rescan the code"))
        assertTrue(unreachableHint(UiState.Reconnecting("a.trycloudflare.com:443", unreachable = true, online = true))!!.contains("new link"))
    }
}
