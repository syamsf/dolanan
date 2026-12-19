package dev.phonetennis.controller.session

import dev.phonetennis.controller.protocol.ToPhone

sealed interface UiState {
    data class Join(val error: String?) : UiState
    data object Connecting : UiState
    data object Reconnecting : UiState
    data object NeedsCalibration : UiState
    data class Waiting(val state: ToPhone.State?) : UiState
    data class Match(val state: ToPhone.State) : UiState
    data class Results(val state: ToPhone.State) : UiState
    data class Fatal(val text: String) : UiState
}
