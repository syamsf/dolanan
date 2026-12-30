package dev.phonetennis.controller.ui

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.session.HoldButton

/**
 * For a sport of throwing. In your turn: buttons to step aside and turn, and in the lower part, for the thumb of the
 * hand that throws, the one to hold while you swing. In the computer's turn that place has Skip.
 */
@Composable
fun BowlScreen(state: ToPhone.State, hold: HoldButton, onItem: () -> Unit, send: (PhoneMsg) -> Unit) {
    if (state.lane == "steer") return SteerScreen()
    var mayThrow by remember { mutableStateOf(false) }
    /** Whether this game has seen a throw: until then the screen says to hold on tight. */
    var thrown by remember { mutableStateOf(false) }
    LaunchedEffect(state.lane, state.screen) {
        if (mayThrow && state.lane != "throw" && state.screen == "match") thrown = true
        mayThrow = state.lane == "throw"
    }
    Column(
        Modifier.fillMaxSize().background(Court).systemBarsPadding().padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(state.score, style = MaterialTheme.typography.displaySmall, textAlign = TextAlign.Center)
        Text(
            when {
                state.screen == "paused" -> word("paused")
                state.lane == "throw" -> word("yourTurn")
                state.lane == "skip" -> word("computersTurn")
                else -> word("watch")
            },
            style = MaterialTheme.typography.titleLarge, color = if (state.lane == "throw") Ball else Color.Unspecified,
        )
        state.banner?.let { Text(it, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center) }
        state.items?.let {
            SentItem(it)
            TurnItem(it, "bowling", state.lane == "throw", onItem)
        }
        when (state.lane) {
            "throw" -> {
                AimButtons(if (state.items == null) 72.dp else 58.dp, send)
                // Seen a rival's items, they have thrown before; and there has to be room to throw.
                if (!thrown && state.items?.sent.isNullOrEmpty()) Text(word("holdTight"), style = MaterialTheme.typography.titleMedium, color = Warn, textAlign = TextAlign.Center)
                DisposableEffect(hold) { onDispose { hold.release() } }
                Pad(word("holdSwing"), word("swingNow"), Modifier.fillMaxWidth().weight(1f), hold::press, hold::release)
            }
            "skip" -> {
                Box(Modifier.weight(1f))
                Pad(word("skip"), word("skip"), Modifier.fillMaxWidth().weight(1.2f), { send(PhoneMsg.Skip) }, {})
            }
        }
    }
}

@Composable
private fun AimButtons(high: Dp, send: (PhoneMsg) -> Unit) {
    var move by remember { mutableIntStateOf(0) }
    var turn by remember { mutableIntStateOf(0) }
    fun aim(m: Int, t: Int) {
        move = m
        turn = t
        send(PhoneMsg.Aim(m, t, SystemClock.elapsedRealtimeNanos() / 1e6))
    }
    AimRow(word("move"), "\u25C0", "\u25B6", high) { aim(it, turn) }
    AimRow(word("turn"), "\u21B6", "\u21B7", high) { aim(move, it) }
}

/** Two buttons to hold, for one way (-1) and the other (1). */
@Composable
private fun AimRow(name: String, left: String, right: String, high: Dp, go: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Pad(left, left, Modifier.weight(1f).height(high), { go(-1) }, { go(0) }, MaterialTheme.typography.displayMedium)
        Text(name, style = MaterialTheme.typography.titleMedium)
        Pad(right, right, Modifier.weight(1f).height(high), { go(1) }, { go(0) }, MaterialTheme.typography.displayMedium)
    }
}

/** A button that tells when a finger is on it and when it has gone. */
@Composable
internal fun Pad(text: String, whileDown: String, modifier: Modifier, onDown: () -> Unit, onUp: () -> Unit, size: TextStyle = MaterialTheme.typography.headlineSmall) {
    var down by remember { mutableStateOf(false) }
    val press by rememberUpdatedState(onDown)
    val letGo by rememberUpdatedState(onUp)
    Box(
        modifier.background(if (down) Ball else CourtLight, RoundedCornerShape(24.dp))
            .held(Unit, { down = true; press() }, { down = false; letGo() }),
        contentAlignment = Alignment.Center,
    ) {
        Text(if (down) whileDown else text, style = size, color = if (down) Court else Ball, textAlign = TextAlign.Center)
    }
}
