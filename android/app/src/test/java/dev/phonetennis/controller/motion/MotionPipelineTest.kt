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
        val p = MotionPipeline(CAL, { false })
        val msgs = flick().flatMap { p.push(it, "serve") }
        assertEquals(1, msgs.size)
        assertTrue(msgs[0] is PhoneMsg.ServeReady)
    }

    @Test fun swingAfterFlickProducesSwing() {
        val p = MotionPipeline(CAL, { false })
        val msgs = flick().flatMap { p.push(it, "serve") } +
            trace(1200.0, FORE, 200, pose(95.0), 1000).flatMap { p.push(it, "serve") }
        assertEquals(2, msgs.size)
        assertTrue(msgs[0] is PhoneMsg.ServeReady)
        assertEquals("fore", (msgs[1] as PhoneMsg.Swing).side)
    }

    @Test fun swingWithoutServePromptIgnoresToss() {
        val p = MotionPipeline(CAL, { false })
        val msgs = flick().flatMap { p.push(it, null) }
        assertTrue(msgs.none { it is PhoneMsg.ServeReady })
    }

    @Test fun leftHandedFlipsForeToBack() {
        val p = MotionPipeline(CAL, { true })
        val msgs = trace(1200.0, FORE, 200, UP).flatMap { p.push(it, null) }
        assertEquals("back", (msgs.single() as PhoneMsg.Swing).side)
        val q = MotionPipeline(CAL, { true })
        val m2 = trace(1200.0, BACK, 200, UP).flatMap { q.push(it, null) }
        assertEquals("fore", (m2.single() as PhoneMsg.Swing).side)
    }

    @Test fun promptClearedResetsToss() {
        val p = MotionPipeline(CAL, { false })
        assertEquals(1, flick().flatMap { p.push(it, "serve") }.count { it is PhoneMsg.ServeReady })
        p.onPromptChanged(false)
        val again = flick().map { it.copy(t = it.t + 2000) }.flatMap { p.push(it, "serve") }
        assertEquals(1, again.count { it is PhoneMsg.ServeReady })
    }

    private fun aimTrace() =
        trace(1000.0, Vec3(0.0, -1.0, 0.0), 200, UP).map { it.copy(rot = facing(0.0)) }

    private fun swingsOf(p: MotionPipeline, samples: List<MotionSample>) =
        samples.flatMap { p.push(it, null) }.filterIsInstance<PhoneMsg.Swing>()

    @Test fun swingCarriesAimFromTheFaceAtContact() {
        val r = swingsOf(MotionPipeline(CAL.copy(forwardDeg = 0.0), anchoredAt = 0.0, leftHanded = { false }), aimTrace())
        assertEquals(1, r.size)
        assertTrue("aim ${r[0].aim}", r[0].aim!! in 45.0..60.0)
    }

    @Test fun noForwardMeansNoAim() {
        val r = swingsOf(MotionPipeline(CAL, { false }), aimTrace())
        assertEquals(1, r.size)
        assertEquals(null, r[0].aim)
    }

    @Test fun `pipeline from saved calibration needs a still hold before aim`() {
        val cal = CAL.copy(forwardDeg = 0.0)
        assertEquals(null, swingsOf(MotionPipeline(cal, { false }), aimTrace())[0].aim)
        val p = MotionPipeline(cal, { false })
        var t = 0
        while (t < 600) { p.observe(mk(t.toDouble(), FORE, 0.0, UP).copy(rot = facing(0.0))); t += 10 }
        val swing = trace(1000.0, Vec3(0.0, -1.0, 0.0), 200, UP, t0 = 600).map { it.copy(rot = facing(0.0)) }
        assertTrue(swingsOf(p, swing)[0].aim != null)
    }

    @Test fun leftHandedSwapsSideButNotAim() {
        val a = swingsOf(MotionPipeline(CAL.copy(forwardDeg = 0.0), anchoredAt = 0.0, leftHanded = { false }), aimTrace())[0]
        val b = swingsOf(MotionPipeline(CAL.copy(forwardDeg = 0.0), anchoredAt = 0.0, leftHanded = { true }), aimTrace())[0]
        assertEquals(a.aim!!, b.aim!!, 1e-9)
        assertTrue(a.side != b.side)
    }

    @Test fun observeRecentresBetweenPoints() {
        val p = MotionPipeline(CAL.copy(forwardDeg = 0.0), anchoredAt = 0.0, leftHanded = { false })
        var t = 0
        while (t < 600) { p.observe(mk(t.toDouble(), FORE, 0.0, UP).copy(rot = facing(20.0))); t += 10 }
        val swing = trace(1000.0, Vec3(0.0, 0.0, 1.0), 200, UP, t0 = 600).map { it.copy(rot = facing(20.0)) }
        val r = swingsOf(p, swing)
        assertEquals(1, r.size)
        assertEquals(18.0, r[0].aim!!, 1.5) // one 10% nudge toward the held 20°
    }

    @Test fun serveSwingPromptNeverTosses() {
        val swing = trace(1200.0, FORE, 200, pose(95.0), 1000)
        val p = MotionPipeline(CAL, { false })
        val msgs = (flick() + swing).flatMap { p.push(it, "serveSwing") }
        assertEquals(0, msgs.count { it is PhoneMsg.ServeReady })
        // The toss-shaped flick is itself a swing when nothing suppresses it; the real swing is last.
        assertEquals(1.0, (msgs.last() as PhoneMsg.Swing).power, 0.0)
        val q = MotionPipeline(CAL, { false })
        val serve = (flick() + swing).flatMap { q.push(it, "serve") }
        assertTrue(serve[0] is PhoneMsg.ServeReady)
    }

    /** Phone flat, top toward the TV; rotating about device z turns it about world Z, so turn > 0 swings left. */
    private fun turnTrace(turn: Double, t0: Int): List<MotionSample> =
        trace(1000.0, Vec3(0.0, 0.0, turn), 200, pose(45.0), t0 = t0).map { it.copy(rot = Quat(1.0, 0.0, 0.0, 0.0)) }

    @Test fun logsTravelAndFollowForLeftAndRightSwings() {
        val lines = ArrayList<String>()
        val p = MotionPipeline(CAL.copy(forwardDeg = 0.0), anchoredAt = 0.0, leftHanded = { false })
        p.onDebug = { lines.add(it) }
        val idle = (700..2990 step 10).map { mk(it.toDouble(), FORE, 0.0, UP).copy(rot = Quat(1.0, 0.0, 0.0, 0.0)) }
        val samples = turnTrace(-1.0, 0) + idle + turnTrace(1.0, 3000) // right, then left
        assertEquals(2, samples.flatMap { p.push(it, null) }.count { it is PhoneMsg.Swing })
        fun field(line: String, key: String) = Regex("$key=(-?[0-9.]+|none)").findAll(line).last().groupValues[1].toDouble()
        val swingLines = lines.filter { it.startsWith("swing ") }
        val followLines = lines.filter { it.startsWith("follow ") }
        assertEquals(2, swingLines.size)
        assertEquals(2, followLines.size)
        val rightTravel = field(swingLines[0], "travel")
        val leftTravel = field(swingLines[1], "travel")
        assertTrue("travel $rightTravel $leftTravel", rightTravel > 45 && leftTravel < -45)
        assertTrue(field(followLines[0], "follow") > 45)
        assertTrue(field(followLines[1], "follow") < -45)
        assertEquals(0.0, field(followLines[0], "tipEnd"), 1.0)
    }

    private fun debugRun(debug: Boolean): List<PhoneMsg> {
        val p = MotionPipeline(CAL.copy(forwardDeg = 0.0), anchoredAt = 0.0, leftHanded = { false })
        val idle = (700..1290 step 10).map { mk(it.toDouble(), FORE, 0.0, UP).copy(rot = Quat(1.0, 0.0, 0.0, 0.0)) }
        return (turnTrace(-1.0, 0) + idle).flatMap { p.push(it, null, debug) }
    }

    @Test fun noDebugSignalsOutsideCalibration() {
        val out = debugRun(false)
        val swing = out.filterIsInstance<PhoneMsg.Swing>().single()
        assertEquals(null, swing.dbg)
        assertEquals(0, out.count { it is PhoneMsg.SwingFollow })
    }

    @Test fun debugSwingCarriesDbg() {
        val out = debugRun(true)
        val swing = out.filterIsInstance<PhoneMsg.Swing>().single()
        val dbg = swing.dbg!!
        assertTrue(dbg.peak!! > 0.0)
        assertEquals(true, dbg.anchored)
        assertEquals(0.0, dbg.fwd!!, 1e-9)
        assertEquals(0.0, dbg.rise!!, 5.0) // a level turn: the tip travels sideways, not up or down
    }

    @Test fun everySwingCarriesWhereTheRacketPoints() {
        val withDbg = debugRun(true).filterIsInstance<PhoneMsg.Swing>().single()
        assertEquals(withDbg.dbg!!.tipDir!!, withDbg.point!!, 1e-9)
        val plain = debugRun(false).filterIsInstance<PhoneMsg.Swing>().single()
        assertEquals(null, plain.dbg)
        assertEquals(withDbg.point!!, plain.point!!, 1e-9) // sent in matches too, not only in calibration
    }

    /** A swing with the phone held level, turning about the world's up: to the left with [rate] deg/s above 0. */
    private fun levelSwing(rate: Double, turnedOver: Boolean): PhoneMsg.Swing {
        val p = MotionPipeline(CAL, leftHanded = { false }) // nobody ever held the phone still: there is no forward
        // Its screen up or, turned over about its length, down: the same turn in the room is the other way round for it.
        val start = if (turnedOver) Quat(0.0, 0.0, 1.0, 0.0) else Quat(1.0, 0.0, 0.0, 0.0)
        var q = start
        val out = (0..400 step 10).flatMap { t ->
            val w = if (t in 100..200) rate else 0.0
            val own = Vec3(0.0, 0.0, if (turnedOver) -w else w)
            val s = mk(t.toDouble(), own, 1.0, UP)
            q = integrateGyro(q, s, 10.0)
            p.push(s.copy(rot = q), null)
        }
        return out.filterIsInstance<PhoneMsg.Swing>().single()
    }

    @Test fun headingsNeedNoForwardAndDoNotMindWhichSideIsInFront() {
        for (turnedOver in listOf(false, true)) {
            val left = levelSwing(800.0, turnedOver)
            val right = levelSwing(-800.0, turnedOver)
            assertEquals(null, left.point)
            assertEquals(-90.0, wrapDeg(left.way!! - left.head!!), 10.0) // the tip goes round to the left: a forehand
            assertEquals(90.0, wrapDeg(right.way!! - right.head!!), 10.0)
        }
    }

    @Test fun debugEmitsOneSwingFollowWithSwingT() {
        val out = debugRun(true)
        val swing = out.filterIsInstance<PhoneMsg.Swing>().single()
        val follows = out.filterIsInstance<PhoneMsg.SwingFollow>()
        assertEquals(1, follows.size)
        assertEquals(swing.t, follows[0].t, 0.0)
        assertTrue(follows[0].follow != null)
        assertTrue(out.indexOf(follows[0]) > out.indexOf(swing))
    }

    /**
     * A second swing starts while the first one's follow-through is still being tracked. The follow
     * can outlast the refractory window only across a gap in the samples, so the trace drops the
     * samples between 300 ms and 360 ms after the first peak.
     */
    @Test fun interruptedFollowStillEmitsOneSwingFollowPerSwing() {
        val p = MotionPipeline(CAL.copy(forwardDeg = 0.0), anchoredAt = 0.0, leftHanded = { false })
        val axis = Vec3(0.0, 0.0, -1.0)
        fun at(t: Int, mag: Double) = mk(t.toDouble(), axis, mag, pose(45.0)).copy(rot = Quat(1.0, 0.0, 0.0, 0.0))
        val first = trace(1000.0, axis, 200, pose(45.0)).map { it.copy(rot = Quat(1.0, 0.0, 0.0, 0.0)) }
            .filter { it.t <= 450.0 } // the first swing ends at 450 (peak at 400)
        val keepTurning = (460..690 step 10).map { at(it, 300.0) } // above the follow's settle rate, below a swing start
        val second = listOf(at(760, 1000.0), at(770, 800.0), at(780, 500.0)) // starts after the 350 ms refractory
        val idle = (790..1200 step 10).map { at(it, 0.0) }
        val out = (first + keepTurning + second + idle).flatMap { p.push(it, null, true) }
        val swings = out.filterIsInstance<PhoneMsg.Swing>()
        val follows = out.filterIsInstance<PhoneMsg.SwingFollow>()
        assertEquals(2, swings.size)
        assertEquals(400.0, swings[0].t, 0.0)
        assertEquals(760.0, swings[1].t, 0.0)
        assertEquals(2, follows.size)
        assertEquals(swings[0].t, follows[0].t, 0.0)
        assertEquals(null, follows[0].follow)
        assertEquals(null, follows[0].tipEnd)
        assertEquals(swings[1].t, follows[1].t, 0.0)
        assertTrue(follows[1].follow != null && follows[1].tipEnd != null)
        assertTrue(out.indexOf(follows[0]) < out.indexOf(swings[1]))
    }

    @Test fun finiteOrNullDropsNaNAndInfinity() {
        assertEquals(1.5, 1.5.finiteOrNull()!!, 0.0)
        assertEquals(null, Double.NaN.finiteOrNull())
        assertEquals(null, Double.POSITIVE_INFINITY.finiteOrNull())
        assertEquals(null, Double.NEGATIVE_INFINITY.finiteOrNull())
        assertEquals(null, (null as Double?).finiteOrNull())
    }
}
