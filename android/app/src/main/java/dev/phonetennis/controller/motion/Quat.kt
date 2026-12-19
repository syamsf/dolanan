package dev.phonetennis.controller.motion

import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

/** Unit quaternion (Hamilton convention). Rotates device coordinates into world coordinates (Z up). */
data class Quat(val w: Double, val x: Double, val y: Double, val z: Double) {
    operator fun times(o: Quat): Quat = Quat(
        w * o.w - x * o.x - y * o.y - z * o.z,
        w * o.x + x * o.w + y * o.z - z * o.y,
        w * o.y - x * o.z + y * o.w + z * o.x,
        w * o.z + x * o.y - y * o.x + z * o.w,
    )

    /** q * v * q^-1 */
    fun rotate(v: Vec3): Vec3 {
        val r = this * Quat(0.0, v.x, v.y, v.z) * Quat(w, -x, -y, -z)
        return Vec3(r.x, r.y, r.z)
    }

    fun normalized(): Quat {
        val n = sqrt(w * w + x * x + y * y + z * z)
        return if (n == 0.0) this else Quat(w / n, x / n, y / n, z / n)
    }

    companion object {
        fun axisAngle(axis: Vec3, deg: Double): Quat {
            val len = axis.length()
            if (len == 0.0) return Quat(1.0, 0.0, 0.0, 0.0)
            val h = Math.toRadians(deg) / 2
            val s = sin(h) / len
            return Quat(cos(h), axis.x * s, axis.y * s, axis.z * s)
        }

        /** Android rotation vector (device to world); w is derived when the sensor omits it. */
        fun fromRotationVector(x: Double, y: Double, z: Double, w: Double?): Quat =
            Quat(w ?: sqrt(max(0.0, 1 - x * x - y * y - z * z)), x, y, z).normalized()
    }
}

/** Body-frame gyro step: omega = (b, g, a) deg/s is the device (x, y, z) rate over dtMs. */
fun integrateGyro(q: Quat, s: MotionSample, dtMs: Double): Quat {
    val omega = Vec3(s.b, s.g, s.a)
    val rate = omega.length()
    if (rate == 0.0) return q
    return (q * Quat.axisAngle(omega, rate * dtMs / 1000.0)).normalized()
}

/** Mean of nearby orientations (sign-aligned component average, normalised); null if empty. */
fun averageQuat(qs: List<Quat>): Quat? {
    val r = qs.firstOrNull() ?: return null
    var w = 0.0; var x = 0.0; var y = 0.0; var z = 0.0
    for (q in qs) {
        val sign = if (q.w * r.w + q.x * r.x + q.y * r.y + q.z * r.z < 0) -1.0 else 1.0
        w += sign * q.w; x += sign * q.x; y += sign * q.y; z += sign * q.z
    }
    return Quat(w, x, y, z).normalized()
}
