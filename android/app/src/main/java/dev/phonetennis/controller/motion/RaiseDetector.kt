package dev.phonetennis.controller.motion

import kotlin.math.sin

/** Steeper than a racket is held between shots. */
private const val UP_DEG = 70.0
/** Slower than this, deg/s, is held still. */
private const val STILL_DPS = 70.0
private const val HOLD_MS = 500.0

/** The phone is held straight up, its top edge on top, and still: once each time it is raised while that is [update]'s `wanted`. */
class RaiseDetector {
    private var since = Double.NaN
    private var done = false

    /** True in the moment it has been held so for long enough. */
    fun update(s: MotionSample, wanted: Boolean): Boolean {
        if (!wanted) {
            since = Double.NaN
            done = false
            return false
        }
        val up = s.grav.y >= sin(Math.toRadians(UP_DEG)) * s.grav.length() && s.grav.length() > 0
        if (!up) done = false // lowered: the page may not have listened the first time
        if (!up || Vec3(s.b, s.g, s.a).length() > STILL_DPS) {
            since = Double.NaN
            return false
        }
        if (since.isNaN()) since = s.t
        if (done || s.t - since < HOLD_MS) return false
        done = true
        return true
    }
}
