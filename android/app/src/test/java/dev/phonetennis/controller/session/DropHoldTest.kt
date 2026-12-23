package dev.phonetennis.controller.session

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DropHoldTest {
    private var now = 1000.0
    private val hold = DropHold { now }

    @Test fun nothingHeldAtFirst() = assertFalse(hold.heldNear(now))

    @Test fun heldCountsUntilLongAfterThePress() {
        hold.press()
        assertTrue(hold.heldNear(9000.0))
    }

    @Test fun aThumbThatSlipsDuringTheSwingStillCounts() {
        hold.press()
        hold.release()
        assertTrue(hold.heldNear(now - 40)) // let go after the contact
        assertTrue(hold.heldNear(now + 250))
        assertFalse(hold.heldNear(now + 251))
    }

    @Test fun aSecondReleaseDoesNotRenewIt() {
        hold.press()
        hold.release()
        now += 1000
        hold.release()
        assertFalse(hold.heldNear(now))
    }

    @Test fun clearForgetsAHeldButton() {
        hold.press()
        hold.clear()
        hold.release()
        assertFalse(hold.heldNear(now))
    }
}
