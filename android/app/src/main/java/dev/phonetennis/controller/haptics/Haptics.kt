package dev.phonetennis.controller.haptics

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

class Haptics(context: Context) {
    private val vibrator: Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }

    private fun play(timings: LongArray) {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        v.vibrate(VibrationEffect.createWaveform(timings, -1))
    }

    fun hit(quality: String) = when (quality) {
        "perfect" -> play(longArrayOf(0, 60))
        "good" -> play(longArrayOf(0, 35))
        else -> play(longArrayOf(0, 15, 60, 15))
    }

    fun toss() = play(longArrayOf(0, 20))

    /** Calibration hold captured: time to swing. */
    fun ready() = play(longArrayOf(0, 120))
}
