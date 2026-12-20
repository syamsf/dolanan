package dev.phonetennis.controller.motion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private fun run(samples: List<MotionSample>): List<DetectedSwing> {
    val d = SwingDetector(CAL)
    return samples.mapNotNull { d.push(it) }
}

private fun tilted(deg: Double) = pose(45 + deg)

class SwingDetectorTest {
    @Test fun noSwingBelowThreshold() {
        assertEquals(emptyList<DetectedSwing>(), run(trace(200.0, FORE, 200, UP)))
    }

    @Test fun forehandPeak1200GivesOneSwingPower1SideFore() {
        val r = run(trace(1200.0, FORE, 200, UP))
        assertEquals(1, r.size)
        assertEquals(1.0, r[0].power, 0.0)
        assertEquals("fore", r[0].side)
        assertEquals(400.0, r[0].t, 0.0)
    }

    @Test fun oppositeAxisGivesBack() {
        val r = run(trace(1200.0, BACK, 200, UP))
        assertEquals(1, r.size)
        assertEquals("back", r[0].side)
    }

    @Test fun powerScales() {
        assertEquals(0.5, run(trace(725.0, FORE, 200, UP))[0].power, 0.05)
    }

    @Test fun doublePeakWithin350msCountsOnce() {
        val a = trace(1200.0, FORE, 200, UP, 0).filter { it.t <= 450 }
        val b = trace(1200.0, FORE, 200, UP, 300, 100).filter { it.t > 450 }
        assertEquals(listOf(500.0), run(trace(1200.0, FORE, 200, UP, 300, 100)).map { it.t })
        assertEquals(1, run(a + b).size)
    }

    @Test fun twoSwings500msApartCountTwice() {
        val a = trace(1200.0, FORE, 200, UP, 0)
        val b = trace(1200.0, FORE, 200, UP, 500)
        assertEquals(2, run((a + b).sortedBy { it.t }).size)
    }

    @Test fun shotTypeFollowsTiltAndPower() {
        assertEquals("lob", run(trace(1200.0, FORE, 200, tilted(70.0)))[0].shot)
        assertEquals("slice", run(trace(1200.0, FORE, 200, tilted(-70.0)))[0].shot)
        // A moderate tilt is the noise calibration saw on plain swings: power picks topspin or flat.
        assertEquals("topspin", run(trace(1200.0, FORE, 200, tilted(40.0)))[0].shot)
        assertEquals("flat", run(trace(600.0, FORE, 200, tilted(-40.0)))[0].shot)
        assertEquals("topspin", run(trace(1200.0, FORE, 200, UP))[0].shot)
        assertEquals("flat", run(trace(600.0, FORE, 200, UP))[0].shot)
    }

    @Test fun heldRotationTimesOutWithExactlyOneSwing() {
        val t0 = 300.0
        val samples = ArrayList<MotionSample>()
        var t = 0.0
        while (t < t0) { samples.add(mk(t, FORE, 0.0, UP)); t += 10 }
        while (t <= t0 + 1200) { samples.add(mk(t, FORE, 700.0, UP)); t += 10 }
        while (t <= t0 + 1500) { samples.add(mk(t, FORE, 0.0, UP)); t += 10 }
        val d = SwingDetector(CAL)
        val out = ArrayList<Pair<Double, DetectedSwing>>()
        samples.forEach { s -> d.push(s)?.let { out.add(s.t to it) } }
        assertEquals(1, out.size)
        assertTrue(out[0].first <= t0 + 1000)
    }

    @Test fun swingDuringSuppressionIsDroppedAndDetectorNotStuck() {
        val d = SwingDetector(CAL)
        d.suppressUntil(700.0)
        val first = trace(1200.0, FORE, 200, UP, 0) // swing 300..500
        assertEquals(0, first.mapNotNull { d.push(it) }.size)
        val second = trace(1200.0, FORE, 200, UP, 1000)
        assertEquals(1, second.mapNotNull { d.push(it) }.size)
    }

    @Test fun contactOrientationComesFromIntegratedGyroNotTheStaleFusedReading() {
        val samples = trace(peakDps = 1000.0, axis = Vec3(0.0, -1.0, 0.0), durationMs = 200, grav = UP)
            .map { it.copy(rot = facing(0.0)) }
        val r = run(samples)
        assertEquals(1, r.size)
        val yaw = faceYaw(r[0].contact!!, 0.0)!!
        assertTrue("yaw $yaw", yaw in 45.0..60.0)
    }

    @Test fun noRotationVectorMeansSwingsWithoutAim() {
        val r = run(trace(1200.0, FORE, 200, UP))
        assertEquals(1, r.size)
        assertEquals(null, r[0].contact)
        assertEquals("fore", r[0].side)
        assertEquals(1.0, r[0].power, 0.0)
        assertEquals("topspin", r[0].shot)
    }

    @Test fun armComingBackWithinReturnWindowIsIgnored() {
        val fore = trace(1200.0, FORE, 200, UP, 0) // peak at 400
        val quickBack = trace(800.0, BACK, 200, UP, 700) // peak at 1100: 700 ms later
        assertEquals(listOf("fore"), run(fore + quickBack).map { it.side })
        val lateBack = trace(800.0, BACK, 200, UP, 1500) // peak at 1900: 1500 ms later
        assertEquals(listOf("fore", "back"), run(fore + lateBack).map { it.side })
    }

    /** A brisk backswing (peak 600 at 400 ms) straight into a hard forehand (peak 1200 at 700 ms). */
    private fun windUpThenSwing(): List<MotionSample> =
        trace(600.0, BACK, 200, UP).filter { it.t < 600 } + trace(1200.0, FORE, 200, UP, 300).filter { it.t >= 600 }

    @Test fun strongerOppositeSwingAfterAWindUpIsKept() {
        assertEquals(listOf("back", "fore"), run(windUpThenSwing()).map { it.side })
    }

    @Test fun swingStartingInsideTheRefractoryAfterAWindUpKeepsItsPeak() {
        val swing = run(windUpThenSwing()).last()
        assertEquals(1.0, swing.power, 0.0)
        assertEquals(700.0, swing.t, 0.0)
    }

    @Test fun strongerOppositeSwingLaterThanAWindUpIsStillTheArmComingBack() {
        val soft = trace(600.0, BACK, 200, UP, 0) // peak at 400
        val hardReturn = trace(1200.0, FORE, 200, UP, 800) // peak at 1200: 800 ms later
        assertEquals(listOf("back"), run(soft + hardReturn).map { it.side })
    }

    @Test fun faceTiltAtContactPicksLobAndSlice() {
        // Roll about the screen normal keeps the face where it was; forehand axis = that roll.
        val cal = Calibration(UP, Vec3(0.0, 0.0, 1.0))
        fun shotWithFace(tiltUp: Double): String {
            val d = SwingDetector(cal)
            return trace(1000.0, Vec3(0.0, 0.0, 1.0), 200, UP).map { it.copy(rot = facing(0.0, tiltUp)) }
                .mapNotNull { d.push(it) }.single().shot
        }
        assertEquals("lob", shotWithFace(70.0))
        assertEquals("slice", shotWithFace(-70.0))
        assertEquals("topspin", shotWithFace(35.0))
        assertEquals("topspin", shotWithFace(-35.0))
        assertEquals("topspin", shotWithFace(0.0))
    }

    @Test fun riseIsTheTipsVerticalTravelAtContact() {
        // Phone flat with its top toward the TV; turning about device x tips the top up or down.
        fun riseFor(axis: Vec3, startTiltDeg: Double): Double {
            val d = SwingDetector(Calibration(UP, FORE))
            val seed = Quat.axisAngle(Vec3(1.0, 0.0, 0.0), startTiltDeg)
            return trace(1000.0, axis, 200, UP).map { it.copy(rot = seed) }.mapNotNull { d.push(it) }.single().riseDeg!!
        }
        assertTrue(riseFor(Vec3(1.0, 0.0, 0.0), -50.0) > 60.0) // tip sweeping up through level
        assertTrue(riseFor(Vec3(-1.0, 0.0, 0.0), 50.0) < -60.0) // tip sweeping down through level
    }

    @Test fun noRotationVectorMeansNoRise() {
        assertEquals(null, run(trace(1200.0, FORE, 200, UP))[0].riseDeg)
    }

    @Test fun tipFollowsThePhoneTop() {
        // Spin about the top axis so the swing leaves device +Y where the seed pose put it.
        val top = Vec3(0.0, 1.0, 0.0)
        fun tipFor(deg: Double): Double {
            val d = SwingDetector(Calibration(UP, top))
            val seed = Quat.axisAngle(Vec3(1.0, 0.0, 0.0), deg)
            return trace(1000.0, top, 200, UP).map { it.copy(rot = seed) }
                .mapNotNull { d.push(it) }.single().tipDeg!!
        }
        assertEquals(90.0, tipFor(90.0), 3.0)
        assertEquals(0.0, tipFor(0.0), 3.0)
        assertEquals(-45.0, tipFor(-45.0), 3.0)
    }
}
