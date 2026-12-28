package dev.phonetennis.controller.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.ToPhone
import kotlinx.coroutines.delay

private val Night = Color(0xFF0B1020)
private val Quiet = Color(0xFF9FB0CC)
private const val LEAVE_WITHIN_MS = 3000L

/** A palm at the edge of the screen can be a "back" too: only the second one within 3 s leaves. Returns whether there was a first one. */
@Composable
fun backTwice(onLeave: () -> Unit): Boolean {
    var leaving by remember { mutableStateOf(false) }
    LaunchedEffect(leaving) {
        if (leaving) { delay(LEAVE_WITHIN_MS); leaving = false }
    }
    BackHandler { if (leaving) onLeave() else leaving = true }
    return leaving
}

/** For a sport with a sword: the whole hand is around the phone, so there is nothing to press and touches do nothing. */
@Composable
fun SwordScreen(state: ToPhone.State, canAim: Boolean, onLeave: () -> Unit) {
    val leaving = backTwice(onLeave)
    Column(
        Modifier.fillMaxSize().background(Night).padding(horizontal = 28.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterVertically),
    ) {
        Text(state.score, style = MaterialTheme.typography.displayLarge, textAlign = TextAlign.Center)
        state.banner?.let { Text(it, style = MaterialTheme.typography.headlineSmall, color = Ball, textAlign = TextAlign.Center) }
        when {
            !canAim -> Text("This phone can\u2019t tell how it is turned, so it can\u2019t be a sword.", color = Warn, textAlign = TextAlign.Center)
            state.sword != "fight" -> Text("Watch the screen", style = MaterialTheme.typography.titleLarge)
            else -> {
                Text("Hold the phone like the handle of a sword. Its top end is the blade.", style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
                Text(
                    "Swing to hit, push forward to stab, hold still to guard.\n\nSword points the wrong way? Point it at the TV and press a volume button.",
                    style = MaterialTheme.typography.titleMedium, color = Quiet, textAlign = TextAlign.Center,
                )
            }
        }
        if (leaving) Text("Back once more to leave", style = MaterialTheme.typography.titleMedium, color = Warn)
    }
}
