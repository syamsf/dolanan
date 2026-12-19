package dev.phonetennis.controller.motion

/** t in ms on the phone clock; a, b, g are rotation rates in deg/s (alpha=z, beta=x, gamma=y). */
data class MotionSample(val t: Double, val a: Double, val b: Double, val g: Double, val grav: Vec3, val rot: Quat? = null)

private const val RAD_TO_DEG = 180.0 / Math.PI

/** Android gyro is rad/s around device x/y/z; gravity (z about +9.8 screen-up) is used as-is. */
fun sampleFromAndroid(
    tMs: Double,
    gyroRadS: FloatArray,
    gravity: FloatArray,
    rotationVector: FloatArray? = null,
): MotionSample =
    MotionSample(
        t = tMs,
        a = gyroRadS[2] * RAD_TO_DEG,
        b = gyroRadS[0] * RAD_TO_DEG,
        g = gyroRadS[1] * RAD_TO_DEG,
        grav = Vec3(gravity[0].toDouble(), gravity[1].toDouble(), gravity[2].toDouble()),
        rot = rotationVector?.takeIf { it.size >= 3 }?.let {
            Quat.fromRotationVector(it[0].toDouble(), it[1].toDouble(), it[2].toDouble(), it.getOrNull(3)?.toDouble())
        },
    )
