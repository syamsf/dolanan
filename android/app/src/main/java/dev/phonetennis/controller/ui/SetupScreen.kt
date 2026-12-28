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
    Screen(scrolls = true) {
        Text(
            when {
                p.holding -> word("holdTitle")
                !p.armed -> word("gripTitle")
                else -> word("swingTitle")
            },
            style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center,
        )
        GuidePicture(if (p.holding) "still" else if (!p.armed) "grip" else "forehand", mirrored = left)
        Text(
            when {
                p.holding -> word("hold")
                !p.armed -> word("grip")
                else -> word("swing")
            },
            textAlign = TextAlign.Center,
        )
        if (p.hint) Text(word("harder"), color = Warn, textAlign = TextAlign.Center)
        TextButton(onClick = vm::startOver) { Text(word("startOver")) }
    }
}
