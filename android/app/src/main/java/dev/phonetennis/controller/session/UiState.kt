package dev.phonetennis.controller.session

import dev.phonetennis.controller.protocol.ToPhone

/** Failed tries, with no successful join yet, after which the phone says it can't reach the laptop. */
const val UNREACHABLE_AFTER = 3

sealed interface UiState {
    data class Join(val error: String?) : UiState
    data object Connecting : UiState
    /**
     * Retrying the socket to [address] ("host:port"). [unreachable]: this join has failed
     * [UNREACHABLE_AFTER] times without ever getting in, so the address itself is probably wrong.
     */
    data class Reconnecting(val address: String, val unreachable: Boolean) : UiState
    data object NeedsCalibration : UiState
    data class Waiting(val state: ToPhone.State?) : UiState
    data class Match(val state: ToPhone.State) : UiState
    data class Results(val state: ToPhone.State) : UiState
    data class Fatal(val text: String) : UiState
}
