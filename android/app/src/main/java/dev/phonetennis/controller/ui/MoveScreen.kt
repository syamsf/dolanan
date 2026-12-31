package dev.phonetennis.controller.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.protocol.TouchPad
import dev.phonetennis.controller.session.PadButtons
import dev.phonetennis.controller.session.PadSender

private val Night = Color(0xFF0B1020)
private val Quiet = Color(0xFF9FB0CC)

/**
 * For a game of quick moves, which reads the phone as a sword: how to hold it, as the game says. The whole hand is around it, so there is nothing to press,
 * unless the game has something for the thumbs: then that has the lower part.
 */
@Composable
fun MoveScreen(state: ToPhone.State, how: List<String>, canAim: Boolean, pad: PadSender, keys: PadButtons, onLeave: () -> Unit) {
    val leaving = backTwice(onLeave)
    if (state.pad != null && !state.pad.isEmpty) return PadScreen(state, state.pad, how, canAim, leaving, pad, keys)
    Column(
        Modifier.fillMaxSize().background(Night).padding(horizontal = 28.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(20.dp, Alignment.CenterVertically),
    ) {
        Text(state.score, style = MaterialTheme.typography.displayLarge, textAlign = TextAlign.Center)
        state.banner?.let { Text(it, style = MaterialTheme.typography.headlineSmall, color = Ball, textAlign = TextAlign.Center) }
        when {
            !canAim -> Text(word("noTurn"), color = Warn, textAlign = TextAlign.Center)
            state.sword != "fight" -> Text(word("watch"), style = MaterialTheme.typography.titleLarge)
            else -> {
                Text(how[if (LocalIndonesian.current) 1 else 0], style = MaterialTheme.typography.headlineSmall, color = Color.White, textAlign = TextAlign.Center)
                Text(word("moveWrong"), style = MaterialTheme.typography.titleMedium, color = Quiet, textAlign = TextAlign.Center)
            }
        }
        if (leaving) Text(word("backAgain"), style = MaterialTheme.typography.titleMedium, color = Warn)
    }
}

@Composable
private fun PadScreen(state: ToPhone.State, pad: TouchPad, how: List<String>, canAim: Boolean, leaving: Boolean, sender: PadSender, keys: PadButtons) {
    Column(Modifier.fillMaxSize().background(Night).padding(start = 12.dp, end = 12.dp, top = 32.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(
            Modifier.fillMaxWidth().weight(1f).padding(horizontal = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        ) {
            Text(state.score, style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center, maxLines = 1)
            state.banner?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = Ball, textAlign = TextAlign.Center) }
            val (text, color) = when {
                leaving -> word("backAgain") to Warn
                !canAim -> word("noTurn") to Warn
                state.sword != "fight" -> word("watch") to Color.White
                else -> how[if (LocalIndonesian.current) 1 else 0] to Color.White
            }
            Fitted(text, MaterialTheme.typography.titleLarge, color, Modifier.fillMaxWidth().weight(1f, fill = false), weight = FontWeight.Medium)
        }
        PadView(pad, sender, keys, Modifier.weight(2f))
    }
}
