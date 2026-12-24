package dev.phonetennis.controller.motion

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

object ThrowConfig {
    /** The arm must have come back this far, degrees, before it can throw. */
    const val BACK_DEG = 25.0
    /** The forward swing begins at this speed, deg/s; slower is an arm put down. */
    const val START_DPS = 120.0
    const val STOP_DPS = 30.0
    /** A throw has reached this speed and turned this far. */
    const val MIN_DPS = 200.0
    const val MIN_ARC_DEG = 35.0
    /** It is over its fastest once it has slowed to this part of it, or at the latest after this much of an arc. */
    const val PAST_PEAK = 0.85
    const val MAX_ARC_DEG = 120.0
    /** A thumb that slips off during the forward swing still throws, this long after, ms. */
    const val GRACE_MS = 250.0
    /** How far back counts as fully back for the bowler on the screen, degrees. */
    const val FULL_BACK_DEG = 80.0
    /** The wrist's turn counts from this long before the fastest moment, ms. */
    const val TWIST_MS = 120.0
    /** The speed is a mean over this long on either side of the fastest moment, ms. */
    const val AROUND_MS = 10.0
    const val GAP_MS = 200.0
    /** The trace around a throw, ms before and after, and its step. */
    const val TRACE_BEFORE_MS = 1300.0
    const val TRACE_AFTER_MS = 150.0
    const val TRACE_STEP_MS = 10.0
}

sealed interface ThrowEvent {
    /** How far the arm is: 0 ready, 1 fully back, then towards 2 swinging forward; null when the ball is put back. */
    data class Arm(val swing: Double?) : ThrowEvent

    /**
     * The ball goes. [t]: when the arm was fastest, which is where it passes straight down; [dps]: how fast, deg/s.
     * [twist]: how far the wrist turned meanwhile, degrees, + = to the left. [dir]: the swing's compass heading,
     * good only for comparing throws; null on a phone without a rotation sensor.
     */
    data class Thrown(val t: Double, val dps: Double, val twist: Double, val dir: Double?) : ThrowEvent

    /** The turning rates, x y z in whole deg/s for every [step] ms, around the throw at [t], from the turn [q]. */
    data class Trace(val t: Double, val q: Quat, val step: Double, val g: List<Int>) : ThrowEvent
}

/**
 * Finds an underarm throw while a button is held. It looks at how the arm turns in the world, not at how the phone
 * points, so it does not matter how the phone is gripped: an arm swinging past straight down turns about a level
 * line across the player, and a wrist that turns meanwhile turns about the upright one.
 *
 * Which way is forward comes from how the phone was held before (its top away from the player or its screen towards
 * them), else from the last throw; else the first big turn is taken for the backswing.
 */
class ThrowDetector {
    /** One sample: the turn before it, and its rates on the phone's own axes and in the world. */
    private class Step(val t: Double, val dt: Double, val before: Quat, val own: Vec3, val world: Vec3)

    private var q: Quat? = null
    private var lastT = Double.NaN
    private val recent = ArrayDeque<Step>()

    /** Level unit vector the player faces, as far as known before this hold. */
    private var facing: Vec3? = null
    private var lastForward: Vec3? = null
    /** Whether there is a rotation sensor. Without one, headings mean nothing from one throw to the next. */
    private var compass = false
    private var traceOf: ThrowEvent.Thrown? = null

    private inner class Hold(val startT: Double, var forward: Vec3?) {
        /** The level part of all turning so far, degrees, until [forward] is known. */
        var turned = Vec3(0.0, 0.0, 0.0)
        /** The arm's angle since the press, + forward, and its foremost and rearmost. */
        var angle = 0.0
        var top = 0.0
        var low = 0.0
        var swinging = false
        var peak = 0.0
        var peakT = 0.0
        var letGoAt = Double.NaN
        var told = Double.NaN
        var toldAt = Double.NEGATIVE_INFINITY
        /** Thrown or put back: nothing more until the next press. */
        var over = false
    }
    private var hold: Hold? = null

    fun reset() {
        q = null
        lastT = Double.NaN
        recent.clear()
        facing = null
        lastForward = null
        hold = null
        traceOf = null
    }

    /** [trace]: also give the trace of each throw, once its follow-through is in. */
    fun push(s: MotionSample, held: Boolean, trace: Boolean = false): List<ThrowEvent> {
        if (!lastT.isNaN() && s.t - lastT > ThrowConfig.GAP_MS) reset()
        val out = ArrayList<ThrowEvent>(2)
        val step = track(s)
        val h = hold
        when {
            h == null && held -> hold = Hold(s.t, facing ?: lastForward).also { tell(it, s.t, out) }
            h == null -> lookForward(s)
            h.over -> if (!held) hold = null
            else -> {
                if (held) h.letGoAt = Double.NaN else if (h.letGoAt.isNaN()) h.letGoAt = s.t
                follow(h, step, trace, out)
                if (!h.over && !held && (!h.swinging || s.t - h.letGoAt > ThrowConfig.GRACE_MS)) {
                    out.add(ThrowEvent.Arm(null))
                    hold = null
                } else if (!h.over) tell(h, s.t, out)
            }
        }
        traceOf?.let { if (s.t - it.t >= ThrowConfig.TRACE_AFTER_MS) { out.add(traceAround(it)); traceOf = null } }
        return out
    }

    /** Keeps the phone's turn: from the rotation sensor while slow, as that lags in a swing, else from the gyroscope. */
    private fun track(s: MotionSample): Step {
        val own = Vec3(s.b, s.g, s.a)
        val dt = if (lastT.isNaN()) 0.0 else s.t - lastT
        lastT = s.t
        compass = s.rot != null
        val before = q ?: s.rot ?: fromGravity(s.grav)
        val slow = own.length() < SLOW_DPS
        val now = when {
            slow && s.rot != null -> s.rot
            slow && hold == null -> fromGravity(s.grav)
            else -> integrateGyro(before, s, dt)
        }
        q = now
        val step = Step(s.t, dt, before, own, now.rotate(own))
        recent.addLast(step)
        while (s.t - recent.first().t > ThrowConfig.TRACE_BEFORE_MS + ThrowConfig.TRACE_AFTER_MS) recent.removeFirst()
        return step
    }

    /** Before the press the player looks at the phone, or holds it like a remote control. */
    private fun lookForward(s: MotionSample) {
        val now = q ?: return
        if (Vec3(s.b, s.g, s.a).length() >= SLOW_DPS) return
        val tip = now.rotate(Vec3(0.0, 1.0, 0.0))
        val screen = now.rotate(Vec3(0.0, 0.0, 1.0))
        val ahead = Vec3(tip.x - screen.x, tip.y - screen.y, 0.0)
        if (tip.z >= HANGING && ahead.length() >= CLEARLY) facing = unit(ahead)
        else if (!compass) facing = null
    }

    private fun follow(h: Hold, step: Step, trace: Boolean, out: MutableList<ThrowEvent>) {
        val sec = step.dt / 1000
        findForward(h, step, sec)
        val f = h.forward ?: return
        // How fast an arm hanging down moves forward with this turn: (0, 0, -1) turned by it, along f.
        val rate = -step.world.y * f.x + step.world.x * f.y
        h.angle += rate * sec
        if (!h.swinging) {
            if (h.angle >= h.top) { h.top = h.angle; h.low = h.angle }
            // An arm that comes forward slowly has not come back as far any more.
            h.low = max(min(h.low, h.angle), h.angle - SLACK_DEG)
            if (rate < ThrowConfig.START_DPS || h.top - h.low < ThrowConfig.BACK_DEG) return
            h.swinging = true
            h.peak = 0.0
        }
        if (rate > h.peak) { h.peak = rate; h.peakT = step.t }
        val arc = h.angle - h.low
        val enough = h.peak >= ThrowConfig.MIN_DPS && arc >= ThrowConfig.MIN_ARC_DEG
        if (enough && (rate <= h.peak * ThrowConfig.PAST_PEAK || arc >= ThrowConfig.MAX_ARC_DEG)) {
            h.over = true
            val thrown = measure(h.peakT, step.t)
            lastForward = if (compass) f else null
            out.add(thrown)
            if (trace) traceOf = thrown
        } else if (rate < ThrowConfig.STOP_DPS) {
            h.swinging = false
            h.top = h.angle
            h.low = h.angle
        }
    }

    /** Learns which way the arm swings, and keeps to it: how the phone was held gives only a rough idea. */
    private fun findForward(h: Hold, step: Step, sec: Double) {
        val known = h.forward
        if (known == null) {
            h.turned = Vec3(h.turned.x + step.world.x * sec, h.turned.y + step.world.y * sec, 0.0)
            if (h.turned.length() < FIRST_TURN_DEG) return
            h.angle = -h.turned.length()
            h.low = h.angle
            h.forward = unit(Vec3(h.turned.y, -h.turned.x, 0.0)) // the opposite of the way it moved
            return
        }
        var x = 0.0
        var y = 0.0
        for (r in recent.asReversed()) {
            if (step.t - r.t > PLANE_MS || r.t <= h.startT) break
            x += r.world.x * r.dt / 1000
            y += r.world.y * r.dt / 1000
        }
        val moved = Vec3(-y, x, 0.0)
        if (moved.length() < PLANE_DEG) return
        val along = unit(moved)
        val same = along dot known
        if (abs(same) < NOT_ACROSS) return
        h.forward = if (same > 0) along else Vec3(-along.x, -along.y, 0.0)
    }

    private fun measure(peakT: Double, now: Double): ThrowEvent.Thrown {
        val near = recent.filter { abs(it.t - peakT) <= ThrowConfig.AROUND_MS }
        val x = near.sumOf { it.world.x } / near.size
        val y = near.sumOf { it.world.y } / near.size
        val twist = recent.filter { it.t >= peakT - ThrowConfig.TWIST_MS && it.t <= now }.sumOf { it.world.z * it.dt / 1000 }
        val way = Vec3(-y, x, 0.0)
        return ThrowEvent.Thrown(peakT, way.length(), twist, if (compass) headingDeg(way) else null)
    }

    private fun tell(h: Hold, t: Double, out: MutableList<ThrowEvent>) {
        val back = ((h.top - h.angle) / ThrowConfig.FULL_BACK_DEG).coerceIn(0.0, 1.0)
        val swing = if (!h.swinging) back
        else 1 + ((h.angle - h.low) / max(h.top - h.low, ThrowConfig.MIN_ARC_DEG)).coerceIn(0.0, 0.95)
        val moved = h.told.isNaN() || abs(swing - h.told) >= TELL_CHANGE
        if (!moved || t - h.toldAt < TELL_MS) return
        h.told = swing
        h.toldAt = t
        out.add(ThrowEvent.Arm(swing))
    }

    private fun traceAround(thrown: ThrowEvent.Thrown): ThrowEvent.Trace {
        val steps = recent.filter { it.t >= thrown.t - ThrowConfig.TRACE_BEFORE_MS }
        val from = steps.first().t
        val g = steps.groupBy { ((it.t - from) / ThrowConfig.TRACE_STEP_MS).toInt() }.toSortedMap().values.flatMap { some ->
            listOf<(Vec3) -> Double>({ it.x }, { it.y }, { it.z }).map { axis -> some.map { axis(it.own) }.average().roundToInt() }
        }
        return ThrowEvent.Trace(thrown.t, steps.first().before, ThrowConfig.TRACE_STEP_MS, g)
    }

    private companion object {
        const val SLOW_DPS = 100.0
        /** The phone's top points down more than this: the arm hangs, and how the phone is turned says little. */
        const val HANGING = -0.3
        const val CLEARLY = 0.5
        const val FIRST_TURN_DEG = 20.0
        const val PLANE_MS = 300.0
        const val PLANE_DEG = 30.0
        /** A turn nearly square to forward, such as rolling the phone in the hand, says nothing about it. */
        const val NOT_ACROSS = 0.35
        const val SLACK_DEG = 15.0
        const val TELL_MS = 33.0
        const val TELL_CHANGE = 0.03
    }
}

private fun unit(v: Vec3): Vec3 = v.length().let { Vec3(v.x / it, v.y / it, v.z / it) }

/** A turn that puts gravity's opposite upright; which way it then faces is anyone's guess. */
internal fun fromGravity(g: Vec3): Quat {
    val len = g.length()
    if (len == 0.0) return Quat(1.0, 0.0, 0.0, 0.0)
    val w = 1 + g.z / len
    return if (w < 1e-6) Quat(0.0, 1.0, 0.0, 0.0) else Quat(w, g.y / len, -g.x / len, 0.0).normalized()
}
