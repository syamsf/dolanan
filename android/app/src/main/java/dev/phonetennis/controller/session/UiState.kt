package dev.phonetennis.controller.session

import dev.phonetennis.controller.protocol.ToPhone

/** Failed tries, with no successful join yet, after which the phone says it can't reach the laptop. */
const val UNREACHABLE_AFTER = 3

/** So long after a game over the internet was lost it will not come back, ms. */
const val GONE_MS = 75_000.0

/** Which of the app's own sentences (ui/AppWords.kt), and its parts: it is put into words where it is shown. */
data class Said(val key: String, val parts: Map<String, String> = emptyMap())

sealed interface UiState {
    data class Join(val error: Said?) : UiState
    data object Connecting : UiState
    /**
     * Retrying the socket to [address] ("host:port"). [unreachable]: this join has failed
     * [UNREACHABLE_AFTER] times without ever getting in, so the address itself is probably wrong.
     * [online]: over the internet.
     */
    data class Reconnecting(val address: String, val unreachable: Boolean, val online: Boolean = false) : UiState
    data object NeedsCalibration : UiState
    data class Waiting(val state: ToPhone.State?) : UiState
    data class Match(val state: ToPhone.State) : UiState
    data class Results(val state: ToPhone.State) : UiState
    data class Fatal(val said: Said) : UiState
}
