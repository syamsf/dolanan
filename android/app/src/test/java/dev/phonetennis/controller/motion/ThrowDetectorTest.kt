package dev.phonetennis.controller.motion

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private val ACROSS = Vec3(1.0, 0.0, 0.0)
private val UPWARD = Vec3(0.0, 0.0, 1.0)
private val ALONG = Vec3(0.0, 1.0, 0.0)

/**
 * An arm with a phone in its hand, 200 samples a second. The player faces [heading], degrees to the right of the
 * world's +Y; [angle] is the arm's, 0 hanging straight down and + forward. [grip] turns the phone in the hand; with
 * none, its top points along the arm and its screen forward.
 */
private class Arm(
    var heading: Double = 0.0,
    var angle: Double = 60.0,
    val grip: Quat = Quat(1.0, 0.0, 0.0, 0.0),
    val rotationSensor: Boolean = true,
) {
    var t = 0.0
    var twist = 0.0
    var held = false
    val detector = ThrowDetector()
    val events = ArrayList<ThrowEvent>()
    val thrown get() = events.filterIsInstance<ThrowEvent.Thrown>()
    val swings get() = events.filterIsInstance<ThrowEvent.Arm>().map { it.swing }
    /** When the arm last passed straight down going forward, and how fast it then was. */
    var bottomT = Double.NaN
    var bottomDps = 0.0

    private fun phone(): Quat =
        Quat.axisAngle(UPWARD, twist - heading) * Quat.axisAngle(ACROSS, angle - 90.0) * grip

    fun sample(angleTo: Double, twistTo: Double = twist) {
        val before = phone()
        if (angle < 0 && angleTo >= 0) { bottomT = t; bottomDps = (angleTo - angle) / DT * 1000 }
        angle = angleTo
        twist = twistTo
        t += DT
        val after = phone()
        // The small turn from one sample to the next, as the phone feels it.
        val d = Quat(before.w, -before.x, -before.y, -before.z) * after
        val sign = if (d.w < 0) -1.0 else 1.0
        val rate = 2 * sign * Math.toDegrees(1.0) / (DT / 1000)
        val down = Quat(after.w, -after.x, -after.y, -after.z).rotate(Vec3(0.0, 0.0, 9.81))
        val s = MotionSample(t, a = d.z * rate, b = d.x * rate, g = d.y * rate, grav = down, rot = if (rotationSensor) after else null)
        events += detector.push(s, held, trace = true)
    }

    fun still(ms: Double) { var left = ms; while (left > 0) { sample(angle); left -= DT } }

    /** From rest to rest, or with [cut] < 1 only the first part of that. */
    fun move(to: Double, ms: Double, twistBy: Double = 0.0, cut: Double = 1.0, onSample: (Double) -> Unit = {}) {
        val from = angle
        val twisted = twist
        val steps = (ms / DT).toInt()
        for (i in 1..(steps * cut).toInt()) {
            val k = i.toDouble() / steps
            val e = (1 - cos(k * PI)) / 2
            onSample(k)
            sample(from + (to - from) * e, twisted + twistBy * e)
        }
    }

    fun press() { held = true; still(100.0) }
    fun letGo() { held = false; still(50.0) }

    /** From in front, down and back, and through. The arm is fastest straight down. */
    fun bowl(ms: Double = 500.0, twistBy: Double = 0.0) {
        move(-80.0, 700.0)
        move(80.0, ms, twistBy)
        still(400.0)
    }

    private companion object { const val DT = 5.0 }
}

class ThrowDetectorTest {
    private val grips = mapOf(
        "along the arm" to Quat(1.0, 0.0, 0.0, 0.0),
        "like a handle, its top forward" to Quat.axisAngle(ACROSS, 80.0),
        "with the screen to the inside" to Quat.axisAngle(ALONG, 70.0) * Quat.axisAngle(ACROSS, 40.0),
    )

    @Test fun aSwingThrowsOnceAsTheArmPassesStraightDown() {
        for ((name, grip) in grips) for (heading in listOf(0.0, 90.0, -135.0)) {
            val arm = Arm(heading, grip = grip)
            arm.still(300.0)
            arm.press()
            arm.bowl()
            assertEquals("$name $heading", 1, arm.thrown.size)
            assertEquals("$name $heading", arm.bottomT, arm.thrown[0].t, 25.0)
            assertEquals("$name $heading", arm.bottomDps, arm.thrown[0].dps, arm.bottomDps * 0.05)
        }
    }

    @Test fun itSaysSoLongBeforeTheSwingIsOver() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.move(-80.0, 700.0)
        arm.move(80.0, 500.0, cut = 0.72)
        assertEquals(1, arm.thrown.size)
    }

    @Test fun softAndHardThrowsMeasureDifferently() {
        val speeds = listOf(900.0, 500.0, 300.0).map { ms ->
            val arm = Arm()
            arm.still(300.0)
            arm.press()
            arm.bowl(ms)
            assertEquals("$ms ms", arm.bottomDps, arm.thrown.single().dps, arm.bottomDps * 0.05)
            arm.thrown[0].dps
        }
        assertTrue("$speeds", speeds[0] < 300 && speeds[1] in 450.0..550.0 && speeds[2] > 750)
    }

    @Test fun aPushForwardBeforeTheBackswingIsNoThrow() {
        val arm = Arm(angle = 0.0, grip = grips.values.elementAt(1))
        arm.still(300.0)
        arm.press()
        arm.move(35.0, 400.0)
        arm.move(-80.0, 600.0)
        assertEquals(emptyList<ThrowEvent>(), arm.thrown)
        arm.move(80.0, 500.0)
        assertEquals(1, arm.thrown.size)
        assertEquals(arm.bottomT, arm.thrown[0].t, 25.0)
    }

    @Test fun puttingTheArmDownSlowlyIsNoThrow() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.move(-60.0, 700.0)
        arm.move(40.0, 2500.0)
        arm.still(200.0)
        assertEquals(emptyList<ThrowEvent>(), arm.thrown)
        // And the next real one counts.
        arm.bowl()
        assertEquals(1, arm.thrown.size)
    }

    @Test fun anArmThatWasNeverBackThrowsNothing() {
        val arm = Arm(angle = 0.0, grip = grips.values.elementAt(1))
        arm.still(300.0)
        arm.press()
        arm.move(110.0, 400.0)
        arm.still(300.0)
        assertEquals(emptyList<ThrowEvent>(), arm.thrown)
    }

    @Test fun aFlickAfterTheArmCameForwardSlowlyIsNoThrow() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.move(-80.0, 700.0)
        arm.move(55.0, 3000.0)
        arm.move(85.0, 150.0)
        arm.still(300.0)
        assertEquals(emptyList<ThrowEvent>(), arm.thrown)
    }

    @Test fun theLastThrowTellsWhichWayIsForward() {
        val arm = Arm(heading = 30.0, angle = 0.0)
        arm.press()
        arm.bowl()
        arm.move(0.0, 600.0)
        arm.letGo()
        arm.press()
        arm.move(35.0, 400.0) // else this push would be taken for the backswing, and the backswing for the throw
        arm.move(-80.0, 500.0)
        assertEquals(1, arm.thrown.size)
        arm.move(80.0, 500.0)
        assertEquals(2, arm.thrown.size)
        assertEquals(arm.bottomT, arm.thrown[1].t, 25.0)
    }

    @Test fun aThumbThatSlipsDuringTheSwingStillThrows() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.move(-80.0, 700.0)
        arm.move(80.0, 500.0) { if (it > 0.35) arm.held = false }
        assertEquals(1, arm.thrown.size)
        assertEquals(arm.bottomT, arm.thrown[0].t, 25.0)
    }

    @Test fun lettingGoBeforeTheForwardSwingPutsTheBallBack() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.move(-80.0, 700.0)
        arm.letGo()
        assertNull(arm.swings.last())
        arm.move(80.0, 500.0)
        assertEquals(emptyList<ThrowEvent>(), arm.thrown)
        assertEquals("said once", 1, arm.swings.count { it == null })
    }

    @Test fun nothingHappensWithoutTheButton() {
        val arm = Arm()
        arm.still(300.0)
        arm.bowl()
        assertEquals(emptyList<ThrowEvent>(), arm.events)
    }

    @Test fun oneThrowForEachPress() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.bowl()
        arm.events.clear()
        arm.bowl()
        assertEquals(emptyList<ThrowEvent>(), arm.events)
        arm.letGo()
        arm.move(60.0, 500.0)
        arm.press()
        arm.bowl()
        assertEquals(1, arm.thrown.size)
    }

    @Test fun theWristTurnsTheBallLeftOrRight() {
        fun twist(by: Double): Double {
            val arm = Arm(heading = 40.0)
            arm.still(300.0)
            arm.press()
            arm.bowl(twistBy = by)
            return arm.thrown.single().twist
        }
        assertEquals(0.0, twist(0.0), 5.0)
        val left = twist(120.0)
        val right = twist(-120.0)
        assertTrue("$left", left > 30)
        assertTrue("$right", right < -30)
    }

    @Test fun theHeadingTellsACrookedSwingFromAStraightOne() {
        fun dir(heading: Double): Double {
            val arm = Arm(heading)
            arm.still(300.0)
            arm.press()
            arm.bowl()
            return arm.thrown.single().dir!!
        }
        assertEquals(20.0, dir(20.0), 3.0)
        assertEquals(-15.0, dir(-15.0), 3.0)
    }

    @Test fun aPhoneWithoutARotationSensorThrowsToo() {
        for ((name, grip) in grips) {
            val arm = Arm(heading = 70.0, grip = grip, rotationSensor = false)
            arm.still(300.0)
            arm.press()
            arm.bowl()
            assertEquals(name, 1, arm.thrown.size)
            assertEquals(name, arm.bottomT, arm.thrown[0].t, 25.0)
            assertNull(name, arm.thrown[0].dir)
        }
    }

    @Test fun aPhoneThatHungDownAllTheTimeTakesTheFirstBigTurnForTheBackswing() {
        val arm = Arm(heading = 30.0, angle = 0.0)
        arm.press()
        arm.bowl()
        assertEquals(1, arm.thrown.size)
        assertEquals(arm.bottomT, arm.thrown[0].t, 25.0)
    }

    @Test fun theArmIsFollowedBackAndForth() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        assertEquals(0.0, arm.swings.first()!!, 1e-9)
        arm.move(-20.0, 700.0)
        val back = arm.swings.last()!!
        assertTrue("$back", back in 0.9..1.0)
        arm.move(20.0, 1500.0)
        val again = arm.swings.last()!!
        assertTrue("$again", again in 0.4..0.6)
        arm.move(-80.0, 700.0)
        assertEquals(1.0, arm.swings.last()!!, 1e-9)
        arm.move(80.0, 500.0, cut = 0.45)
        val coming = arm.swings.last()!!
        assertTrue("$coming", coming > 1.2 && coming < 2.0)
    }

    @Test fun theArmIsNotToldMoreOftenThanAScreenNeeds() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.still(1000.0)
        assertEquals("an arm that is still says so once", 1, arm.swings.size)
        arm.move(-80.0, 1000.0)
        assertTrue("${arm.swings.size}", arm.swings.size in 8..20) // fully back after 80 of the 140 degrees
    }

    @Test fun theTraceCoversTheThrow() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.bowl()
        val trace = arm.events.filterIsInstance<ThrowEvent.Trace>().single()
        assertEquals(arm.thrown[0].t, trace.t, 1e-9)
        assertEquals(0, trace.g.size % 3)
        assertTrue("${trace.g.size}", trace.g.size in 300..600)
        // Its fastest is the throw.
        val fastest = trace.g.chunked(3).maxOf { (x, y, z) -> Vec3(x.toDouble(), y.toDouble(), z.toDouble()).length() }
        assertEquals(arm.thrown[0].dps, fastest, 25.0)
        assertTrue(arm.events.indexOf(trace) > arm.events.indexOf(arm.thrown[0]))
    }

    @Test fun aHoleInTheSamplesStartsAfresh() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        arm.move(-80.0, 700.0)
        arm.t += 1000.0
        arm.move(80.0, 500.0)
        assertEquals("the backswing was before the hole", emptyList<ThrowEvent>(), arm.thrown)
        assertNotNull(arm.swings.last())
    }

    @Test fun aRestingHandThatShakesDoesNothing() {
        val arm = Arm()
        arm.still(300.0)
        arm.press()
        for (i in 0..600) arm.sample(60 + 1.5 * sin(i / 5.0))
        assertEquals(emptyList<ThrowEvent>(), arm.thrown)
    }
}
