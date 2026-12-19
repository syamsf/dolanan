package dev.phonetennis.controller.motion

import kotlin.math.acos
import kotlin.math.sqrt

data class Vec3(val x: Double, val y: Double, val z: Double) {
    fun length(): Double = sqrt(x * x + y * y + z * z)
    infix fun dot(o: Vec3): Double = x * o.x + y * o.y + z * o.z
}

/** Angle between two vectors in degrees; 0 when either is the zero vector. */
fun angleBetween(a: Vec3, b: Vec3): Double {
    val la = a.length()
    val lb = b.length()
    if (la == 0.0 || lb == 0.0) return 0.0
    val cos = (a dot b) / (la * lb)
    return Math.toDegrees(acos(cos.coerceIn(-1.0, 1.0)))
}
