package dev.phonetennis.controller.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.text.style.TextAlign
import dev.phonetennis.controller.AppViewModel

@Composable
fun SetupScreen(vm: AppViewModel) {
    val p by vm.setup.collectAsState()
    Screen {
        Text(
            when {
                p.holding -> "Hold still like a racket, screen facing the TV"
                !p.armed -> "Get into your grip and pause"
                else -> "Now swing a forehand"
            },
            style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center,
        )
        Text(
            when {
                p.holding -> "Turn the screen to face the TV and hold still. The phone buzzes when it's done."
                !p.armed -> "Hold the phone the way you play and keep still. It buzzes again when it's ready."
                else -> "Swing it like you're hitting the ball"
            },
            textAlign = TextAlign.Center,
        )
        if (p.hint) Text("Didn't catch that — swing a bit harder", color = Warn, textAlign = TextAlign.Center)
        TextButton(onClick = vm::startOver) { Text("Start over") }
    }
}
