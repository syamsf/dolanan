package dev.phonetennis.controller.ui

import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.text.style.TextAlign

@Composable
fun FatalScreen(text: String, onBack: () -> Unit) {
    Screen {
        Text(text, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        Button(onClick = onBack) { Text("Back to join") }
    }
}
