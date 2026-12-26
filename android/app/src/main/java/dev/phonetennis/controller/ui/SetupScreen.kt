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
    val left by vm.leftHanded.collectAsState()
    Screen {
        Text(
            when {
                p.holding -> "Screen to the TV, camera to you"
                !p.armed -> "Get into your grip and pause"
                else -> "Now swing a forehand"
            },
            style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center,
        )
        GuidePicture(if (p.holding) "still" else if (!p.armed) "grip" else "forehand", mirrored = left)
        Text(
            when {
                p.holding -> "Hold it upright, top edge up, and keep still until it buzzes: you can't read it then, so wait for the buzz. Then take your grip like a racket, keep still until it buzzes again, and swing a forehand."
                !p.armed -> "The bottom end is the handle, the top edge is the racket's head. Either side may face forward. Keep still until it buzzes again."
                else -> "Swing it like you're hitting the ball. The bottom end is the handle; either side may face forward."
            },
            textAlign = TextAlign.Center,
        )
        if (p.hint) Text("Didn't catch that — swing a bit harder", color = Warn, textAlign = TextAlign.Center)
        TextButton(onClick = vm::startOver) { Text("Start over") }
    }
}
