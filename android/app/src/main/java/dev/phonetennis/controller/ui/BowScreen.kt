package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.changedToDown
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.session.BowString
import dev.phonetennis.controller.session.LEAST_PULL

/** A full pull, about 5 cm, or less on a small screen. */
private val FULL_PULL = 320.dp
private const val MOST_OF_PAD = 0.5f
/** The dot's place, and how far down a pull may begin, so that there is room for all of it: parts of the pad's height. */
private const val DOT_AT = 0.16f
private const val BEGIN_ABOVE = 0.45f

/** For a sport with a bow: in your turn its string to pull, in the computer's a button to skip that. */
@Composable
fun BowScreen(state: ToPhone.State, string: BowString, canAim: Boolean, onItem: () -> Unit, send: (PhoneMsg) -> Unit) {
    Column(
        Modifier.fillMaxSize().background(Court).systemBarsPadding().padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(state.score, style = MaterialTheme.typography.displaySmall, textAlign = TextAlign.Center)
        Text(
            when {
                state.screen == "paused" -> word("paused")
                state.bow == "shoot" -> word("yourTurn")
                state.bow == "skip" -> word("computersTurn")
                else -> word("watch")
            },
            style = MaterialTheme.typography.titleLarge, color = if (state.bow == "shoot") Ball else Color.Unspecified,
        )
        state.banner?.let { Text(it, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center) }
        state.items?.let {
            SentItem(it)
            TurnItem(it, "archery", state.bow == "shoot", onItem)
        }
        when {
            !canAim -> Text(word("cannotAim"), color = Warn, textAlign = TextAlign.Center)
            state.bow == "shoot" -> StringPad(string, state.how?.takeIf { it.size == 2 }, Modifier.fillMaxWidth().weight(1f))
        }
        if (state.bow == "skip") {
            Box(Modifier.weight(1f))
            Pad(word("skip"), word("skip"), Modifier.fillMaxWidth().weight(1.2f), { send(PhoneMsg.Skip) }, {})
        }
    }
}

/** [how]: what another game than archery says of it, in both languages. Only a finger put down here, in this turn, takes the string: when this goes away in a pull, nothing is shot. */
@Composable
private fun StringPad(string: BowString, how: List<String>?, modifier: Modifier) {
    /** As [BowString.pull], for drawing. */
    var shown by remember { mutableStateOf<Float?>(null) }
    Box(
        modifier.background(CourtLight, RoundedCornerShape(28.dp)).pointerInput(string) {
            val full = minOf(FULL_PULL.toPx(), size.height * MOST_OF_PAD)
            // Not awaitEachGesture: that waits until every finger is up, and the hand that holds the phone may be resting on it.
            awaitPointerEventScope {
                fun PointerEvent.taking() = changes.find { it.changedToDown() && it.position.y <= size.height * BEGIN_ABOVE }
                while (true) {
                    var finger = awaitPointerEvent().taking() ?: continue
                    string.take()
                    shown = 0f
                    try {
                        while (true) {
                            val event = awaitPointerEvent()
                            // The one that took it was only resting there: this one means to pull.
                            if (shown!! < LEAST_PULL) event.taking()?.let {
                                finger = it
                                string.take()
                            }
                            val c = event.changes.find { it.id == finger.id } ?: break
                            if (!c.pressed) {
                                // Android marks a touch that it takes away, for a gesture of its own, as already used.
                                if (!c.isConsumed) string.lift()
                                break
                            }
                            val to = ((c.position.y - finger.position.y) / full).coerceIn(0f, 1f)
                            string.move(to.toDouble())
                            shown = to
                        }
                    } finally {
                        string.breakOff() // nothing, after a lift
                        shown = null
                    }
                }
            }
        },
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val top = size.height * DOT_AT
            val y = top + (shown ?: 0f) * minOf(FULL_PULL.toPx(), size.height * MOST_OF_PAD)
            val dot = Offset(size.width / 2, y)
            for (x in listOf(0f, size.width)) drawLine(Ball, Offset(x, top), dot, 8f)
            drawCircle(Ball, (if (shown == null) 18.dp else 22.dp + 12.dp * shown!!).toPx(), dot)
        }
        val pull = shown
        Text(
            when {
                pull == null -> how?.get(if (LocalIndonesian.current) 1 else 0) ?: word("stringHow")
                pull >= 1f -> word("fullPull")
                pull < LEAST_PULL -> word(if (how == null) "putBack" else "letDown")
                else -> word("pulling")
            },
            Modifier.align(Alignment.BottomCenter).padding(24.dp),
            style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center,
        )
    }
}
