package dev.phonetennis.controller.motion

import dev.phonetennis.controller.protocol.PhoneMsg
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class MotionPipelineTest {
    /** Idle 300 ms, then 200 ms flick: gravity rises 45 -> 95 deg while rotating at 400 dps. */
    private fun flick(): List<MotionSample> {
        val out = ArrayList<MotionSample>()
        var t = 0
        while (t < 300) { out.add(mk(t.toDouble(), FORE, 0.0, UP)); t += 10 }
        var dt = 0
        while (dt <= 200) {
            out.add(mk((300 + dt).toDouble(), FORE, 400.0, pose(45 + 50.0 * dt / 200)))
            dt += 10
        }
        t = 510
        while (t < 700) { out.add(mk(t.toDouble(), FORE, 0.0, pose(95.0))); t += 10 }
        return out
    }

    @Test fun flickWithServePromptEmitsOnlyServeReady() {
        val p = MotionPipeline(CAL) { false }
        val msgs = flick().flatMap { p.push(it, true) }
        assertEquals(1, msgs.size)
        assertTrue(msgs[0] is PhoneMsg.ServeReady)
    }

    @Test fun swingAfterFlickProducesSwing() {
        val p = MotionPipeline(CAL) { false }
        val msgs = flick().flatMap { p.push(it, true) } +
            trace(1200.0, FORE, 200, pose(95.0), 1000).flatMap { p.push(it, true) }
        assertEquals(2, msgs.size)
        assertTrue(msgs[0] is PhoneMsg.ServeReady)
        assertEquals("fore", (msgs[1] as PhoneMsg.Swing).side)
    }

    @Test fun swingWithoutServePromptIgnoresToss() {
        val p = MotionPipeline(CAL) { false }
        val msgs = flick().flatMap { p.push(it, false) }
        assertTrue(msgs.none { it is PhoneMsg.ServeReady })
    }

    @Test fun leftHandedFlipsForeToBack() {
        val p = MotionPipeline(CAL) { true }
        val msgs = trace(1200.0, FORE, 200, UP).flatMap { p.push(it, false) }
        assertEquals("back", (msgs.single() as PhoneMsg.Swing).side)
        val q = MotionPipeline(CAL) { true }
        val m2 = trace(1200.0, BACK, 200, UP).flatMap { q.push(it, false) }
        assertEquals("fore", (m2.single() as PhoneMsg.Swing).side)
    }

    @Test fun promptClearedResetsToss() {
        val p = MotionPipeline(CAL) { false }
        assertEquals(1, flick().flatMap { p.push(it, true) }.count { it is PhoneMsg.ServeReady })
        p.onPromptChanged(false)
        val again = flick().map { it.copy(t = it.t + 2000) }.flatMap { p.push(it, true) }
        assertEquals(1, again.count { it is PhoneMsg.ServeReady })
    }
}
