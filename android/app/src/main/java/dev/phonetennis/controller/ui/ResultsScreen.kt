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

private val ANSWERS = listOf("easy", "right", "hard")

/** [onFelt] gets the answer to "How was that?" (easy, right or hard); another tap changes it. */
@Composable
fun ResultsScreen(state: ToPhone.State, onFelt: (String) -> Unit) {
    var answer by rememberSaveable { mutableStateOf<String?>(null) }
    Screen {
        // A table says who won, and not only a number.
        val said = state.table?.say?.let { tell(it.key, it.parts, LocalIndonesian.current) }
        Text(said ?: state.score, style = if (said == null) MaterialTheme.typography.displayMedium else MaterialTheme.typography.headlineLarge, textAlign = TextAlign.Center)
        if (state.ask == true) {
            Text(word(if (answer == null) "howWasIt" else "thanks"), style = MaterialTheme.typography.titleLarge)
            for (value in ANSWERS) {
                Button(
                    onClick = { answer = value; onFelt(value) },
                    colors = ButtonDefaults.buttonColors(containerColor = if (answer == value) Ball else TeamA, contentColor = Court),
                    modifier = Modifier.fillMaxWidth(),
                ) { Text(word(value), style = MaterialTheme.typography.titleLarge) }
            }
        }
        Text(word("waiting"), style = MaterialTheme.typography.titleMedium)
    }
}
