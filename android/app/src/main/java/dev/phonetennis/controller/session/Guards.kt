package dev.phonetennis.controller.session

/** Decides when the toss detector must be re-armed, including after prompt changes the phone never saw. */
class PromptTracker {
    private var last = false
    private var restarted = true

    /** Sensors were (re)started: whatever happened while they were off is unknown. */
    @Synchronized fun restart() { restarted = true }

    /** True when the toss detector must be reset: the prompt fell, or sensors just restarted. */
    @Synchronized fun shouldRearm(prompt: Boolean): Boolean {
        val r = restarted || (last && !prompt)
        last = prompt
        restarted = false
        return r
    }
}

/** First-time calibration always runs; a recalibration only counts while the phone sits in Waiting. */
fun calibrationActive(ui: UiState, recalibrating: Boolean): Boolean =
    ui is UiState.NeedsCalibration || (recalibrating && ui is UiState.Waiting)

/** The hint under "Reconnecting…" once the laptop looks unreachable; null while still trying normally. */
fun unreachableHint(u: UiState.Reconnecting): String? =
    if (!u.unreachable) null
    else if (u.online) "Can't reach the game. Check this phone's internet, or ask your friend for a new link."
    else "Can't reach the laptop at ${u.address}. Rescan the code on the laptop, and check this phone is on the same Wi-Fi."
