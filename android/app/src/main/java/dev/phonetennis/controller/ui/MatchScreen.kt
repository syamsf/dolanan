package dev.phonetennis.controller.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.style.TextAlign
import dev.phonetennis.controller.AppViewModel
import dev.phonetennis.controller.protocol.ToPhone

@Composable
fun MatchScreen(vm: AppViewModel, state: ToPhone.State) {
    val flash = remember { Animatable(0f) }
    val flashColor = remember { androidx.compose.runtime.mutableStateOf(Good) }
    LaunchedEffect(Unit) {
        vm.session.hits.collect { hit ->
            flashColor.value = when (hit.quality) { "perfect" -> Ball; "good" -> Good; else -> Color(0xFF9AA8A1) }
            flash.snapTo(0.85f)
            flash.animateTo(0f, androidx.compose.animation.core.tween(350))
        }
    }
    Box(Modifier.fillMaxSize()) {
        Screen {
            Text(state.score, style = MaterialTheme.typography.displayMedium, textAlign = TextAlign.Center)
            if (state.screen == "paused") Text("Paused", style = MaterialTheme.typography.titleLarge)
            if (state.prompt == "serve") {
                Text(
                    "Flick up to toss, then swing",
                    style = MaterialTheme.typography.headlineMedium, color = Ball, textAlign = TextAlign.Center,
                )
            }
            if (state.prompt == "serveSwing") {
                Text(
                    "Swing to serve",
                    style = MaterialTheme.typography.headlineMedium, color = Ball, textAlign = TextAlign.Center,
                )
            }
            state.banner?.let { Text(it, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center) }
        }
        Box(
            Modifier.fillMaxSize().graphicsLayer { alpha = flash.value }.background(flashColor.value),
        )
    }
}
