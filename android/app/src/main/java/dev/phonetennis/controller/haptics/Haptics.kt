package dev.phonetennis.controller.haptics

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/** A vibration: [timings] alternate off and on, ms, starting with off. [strength] 1..255, or the phone's own default. */
data class Buzz(val timings: List<Long>, val strength: Int = VibrationEffect.DEFAULT_AMPLITUDE) {
    fun amplitudes(): IntArray = IntArray(timings.size) { if (it % 2 == 0) 0 else strength }
}

/** What a hit feels like: a special one by its kind, an ordinary one by its quality. */
fun patternFor(quality: String, kind: String?): Buzz = when (kind) {
    "smash" -> Buzz(listOf(0, 90), 255)
    "save" -> Buzz(listOf(0, 40, 50, 60))
    "offBalance" -> Buzz(listOf(0, 12, 40, 12, 40, 12))
    "drop" -> Buzz(listOf(0, 20))
    "pins" -> Buzz(listOf(0, 80))
    "arrow" -> when (quality) {
        "perfect" -> Buzz(listOf(0, 95), 230)
        "good" -> Buzz(listOf(0, 65), 150)
        else -> Buzz(listOf(0, 40), 90)
    }
    "ten" -> Buzz(listOf(0, 70, 50, 70, 50, 160), 255)
    "strike" -> Buzz(listOf(0, 90, 60, 90, 60, 260), 255)
    // A sword's: its hit is one thud, being hit two heavy ones, a block a quick double click, being blocked a rattle.
    "cut" -> when (quality) {
        "perfect" -> Buzz(listOf(0, 90), 255)
        "good" -> Buzz(listOf(0, 60), 180)
        else -> Buzz(listOf(0, 30), 100)
    }
    "struck" -> if (quality == "weak") Buzz(listOf(0, 50, 40, 40), 140) else Buzz(listOf(0, 150, 50, 110), 255)
    "block" -> Buzz(listOf(0, 25, 35, 25), 255)
    "blocked" -> Buzz(listOf(0, 18, 28, 18, 28, 18, 28, 18), 200)
    "splash" -> Buzz(listOf(0, 60, 50, 120, 50, 280), 255)
    // At a table with a gun: a heart while it points at you, a shot without a bang, one with, and a stroke of a hand.
    "beat" -> Buzz(listOf(0, 40, 170, 40), 90)
    "click" -> Buzz(listOf(0, 15))
    "bang" -> Buzz(listOf(0, 400), 255)
    "tick" -> Buzz(listOf(0, 12))
    // An item was won: two quick ones, up.
    "item" -> Buzz(listOf(0, 25, 45, 70), 200)
    // The meter is full: it swells.
    "full" -> Buzz(listOf(0, 40, 60, 80, 60, 200), 255)
    else -> when (quality) {
        "perfect" -> Buzz(listOf(0, 60))
        "good" -> Buzz(listOf(0, 35))
        else -> Buzz(listOf(0, 15, 60, 15))
    }
}

/** The string's tick number [n] of [of] as it tightens; the last one says that it is fully back. */
fun tickFor(n: Int, of: Int): Buzz = Buzz(listOf(0, if (n >= of) 30 else 12), (40 + 200 * n / of).coerceIn(1, 255))

class Haptics(context: Context) {
    private val vibrator: Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }

    /**
     * Always says the buzz belongs to a game. Without that, Android takes a short buzz for touch
     * feedback and drops it when the user has touch feedback turned off.
     */
    private fun play(b: Buzz) {
        val v = vibrator ?: return
        if (!v.hasVibrator()) return
        val effect = VibrationEffect.createWaveform(b.timings.toLongArray(), b.amplitudes(), -1)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA))
        } else {
            @Suppress("DEPRECATION")
            v.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build())
        }
    }

    fun hit(quality: String, kind: String?) = play(patternFor(quality, kind))

    fun toss() = play(Buzz(listOf(0, 20)))

    /** The ball has left the hand. */
    fun thrown() = play(Buzz(listOf(0, 45)))

    /** A button on the screen went down. */
    fun press() = play(Buzz(listOf(0, 12)))

    fun tick(n: Int, of: Int) = play(tickFor(n, of))

    /** The arrow has left the string, [pull] (0..1) of the way back. */
    fun loosed(pull: Double) = play(Buzz(listOf(0, 50), (255 * pull).toInt().coerceIn(1, 255)))

    /** Calibration hold captured: time to swing. */
    fun ready() = play(Buzz(listOf(0, 120)))
}
