package dev.phonetennis.controller.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import dev.phonetennis.controller.protocol.ToPhone

private val ANSWERS = listOf("easy" to "Too easy", "right" to "About right", "hard" to "Too hard")

/** [onFelt] gets the answer to "How was that?" (easy, right or hard); another tap changes it. */
@Composable
fun ResultsScreen(state: ToPhone.State, onFelt: (String) -> Unit) {
    var answer by rememberSaveable { mutableStateOf<String?>(null) }
    Screen {
        Text(state.score, style = MaterialTheme.typography.displayMedium, textAlign = TextAlign.Center)
        if (state.ask == true) {
            Text(if (answer == null) "How was that?" else "Thanks!", style = MaterialTheme.typography.titleLarge)
            for ((value, label) in ANSWERS) {
                Button(
                    onClick = { answer = value; onFelt(value) },
                    colors = ButtonDefaults.buttonColors(containerColor = if (answer == value) Ball else TeamA, contentColor = Court),
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(label, style = MaterialTheme.typography.titleLarge) }
            }
        }
        Text("Waiting for the host", style = MaterialTheme.typography.titleMedium)
    }
}
