package dev.phonetennis.controller.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.text.style.TextAlign
import dev.phonetennis.controller.protocol.ToPhone

@Composable
fun ResultsScreen(state: ToPhone.State) {
    Screen {
        Text(state.score, style = MaterialTheme.typography.displayMedium, textAlign = TextAlign.Center)
        Text("Waiting for the host", style = MaterialTheme.typography.titleLarge)
    }
}
