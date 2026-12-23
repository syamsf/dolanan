package dev.phonetennis.controller.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.AppViewModel
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.session.DropHold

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
        DropButton(vm.dropHold, state.drop == true, Modifier.align(Alignment.BottomCenter))
        Box(
            Modifier.fillMaxSize().graphicsLayer { alpha = flash.value }.background(flashColor.value),
        )
    }
}

/**
 * The lower half of the screen, for the thumb of the hand that holds the racket. A thumb that slides off still
 * holds it. It feels touches also while not [shown], so a thumb that stays down through a pause still counts after it.
 */
@Composable
private fun DropButton(hold: DropHold, shown: Boolean, modifier: Modifier) {
    var down by remember { mutableStateOf(false) }
    DisposableEffect(hold) { onDispose { hold.clear() } }
    Box(
        modifier.fillMaxWidth().fillMaxHeight(0.5f).systemBarsPadding().padding(24.dp)
            .background(if (!shown) Color.Transparent else if (down) Ball else CourtLight, RoundedCornerShape(28.dp))
            .pointerInput(hold) {
                awaitEachGesture {
                    awaitFirstDown()
                    hold.press()
                    down = true
                    try {
                        do {
                            val event = awaitPointerEvent()
                        } while (event.changes.any { it.pressed })
                    } finally {
                        hold.release()
                        down = false
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        if (shown) Text(
            if (down) "Drop shot" else "Hold for drop shot",
            style = MaterialTheme.typography.headlineSmall, color = if (down) Court else Ball, textAlign = TextAlign.Center,
        )
    }
}
