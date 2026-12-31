package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.PadButton
import dev.phonetennis.controller.protocol.TouchPad
import dev.phonetennis.controller.session.PadButtons
import dev.phonetennis.controller.session.PadSender
import dev.phonetennis.controller.session.STICK_REACH

private val Plate = Color(0xFF131B30)
private val Key = Color(0xFF22304F)
private val PadHint = Color(0xFF7384A6)
private const val BOTH_WAYS = "\u25C0   \u25B6"
private val PadShape = RoundedCornerShape(24.dp)

/** For the thumbs, in a game of quick moves: on the left where one runs or aims, on the right what one presses. Each with the whole width where there is nothing else. */
@Composable
fun PadView(pad: TouchPad, sender: PadSender, keys: PadButtons, modifier: Modifier = Modifier) {
    LaunchedEffect(pad.buttons) { keys.shown(pad.buttons) }
    DisposableEffect(keys) { onDispose { keys.shown(emptyList()) } }
    // A thumb that comes in from the side is no "back".
    Row(modifier.fillMaxWidth().systemGestureExclusion(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        // The same one goes on when only the buttons change: the thumb stays on it.
        pad.drag?.let { drag -> key(drag) { DragArea(drag == "stick", sender, Modifier.weight(if (pad.buttons.isEmpty()) 1f else 0.55f).fillMaxHeight()) } }
        if (pad.buttons.isNotEmpty()) {
            Column(Modifier.weight(if (pad.drag == null) 1f else 0.45f).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                for (b in pad.buttons) PadKey(b, keys, Modifier.fillMaxWidth().weight(if (b.main) 1.4f else 1f).heightIn(min = 72.dp))
            }
        }
    }
}

/** Where a thumb landed, and where it is now, px. */
private data class Thumb(val from: Offset, val at: Offset)

@Composable
private fun DragArea(stick: Boolean, sender: PadSender, modifier: Modifier) {
    var thumb by remember { mutableStateOf<Thumb?>(null) }
    Box(
        modifier.background(Plate, PadShape).clipToBounds()
            .pointerInput(sender) { if (stick) sticks(sender) { thumb = it } else turns(sender) { thumb = it } },
        contentAlignment = Alignment.Center,
    ) {
        val t = thumb
        if (t == null || !stick) Column(Modifier.padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (!stick) Text(BOTH_WAYS, style = MaterialTheme.typography.headlineMedium, color = if (t == null) PadHint else Ball)
            Text(word(if (stick) "padRun" else "padTurn"), style = MaterialTheme.typography.titleMedium, color = PadHint, textAlign = TextAlign.Center)
        }
        if (t != null && stick) Canvas(Modifier.fillMaxSize()) {
            val reach = STICK_REACH.toFloat() * density
            val off = t.at - t.from
            val far = off.getDistance()
            drawCircle(PadHint, reach, t.from, style = Stroke(3.dp.toPx()))
            drawCircle(Ball, 26.dp.toPx(), t.from + if (far > reach) off * (reach / far) else off)
        }
    }
}

private suspend fun PointerInputScope.sticks(sender: PadSender, show: (Thumb?) -> Unit) = oneThumb({ sender.stickDown() }, { sender.stickUp() }, show) { from, _, at ->
    sender.stick(((at.x - from.x) / density).toDouble(), ((from.y - at.y) / density).toDouble())
}

private suspend fun PointerInputScope.turns(sender: PadSender, show: (Thumb?) -> Unit) = oneThumb({ sender.turnDown() }, { sender.turnUp() }, show) { _, was, at ->
    val wide = size.width.coerceAtLeast(1)
    sender.turn(((at.x - was.x) / wide).toDouble(), ((was.y - at.y) / wide).toDouble())
}

/** Follows the first finger that lands, wherever it goes, until it is lifted; another one meanwhile is none. */
private suspend fun PointerInputScope.oneThumb(down: () -> Unit, up: () -> Unit, show: (Thumb?) -> Unit, move: (from: Offset, was: Offset, at: Offset) -> Unit) = awaitEachGesture {
    val first = awaitFirstDown(requireUnconsumed = false)
    first.consume()
    val from = first.position
    var was = from
    down()
    show(Thumb(from, from))
    try {
        while (true) {
            val c = awaitPointerEvent().changes.firstOrNull { it.id == first.id } ?: break
            if (!c.pressed) break
            c.consume()
            if (c.position == was) continue
            move(from, was, c.position)
            was = c.position
            show(Thumb(from, was))
        }
    } finally {
        up()
        show(null)
    }
}

/** It keeps its place when the game puts another one there: a finger that is still on it had pressed the one before. */
@Composable
private fun PadKey(b: PadButton, keys: PadButtons, modifier: Modifier) {
    var down by remember { mutableStateOf(false) }
    var pressed by remember { mutableStateOf<String?>(null) }
    val now by rememberUpdatedState(b)
    val back = if (down) (if (b.main) Color.White else Ball) else if (b.main) Ball else Key
    Box(
        modifier.background(back, PadShape).held(
            keys,
            { down = true; pressed = now.id; keys.press(now) },
            { down = false; pressed?.let(keys::release); pressed = null },
        ).padding(horizontal = 10.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Fitted(
            b.text[if (LocalIndonesian.current) 1 else 0],
            if (b.main) MaterialTheme.typography.headlineLarge else MaterialTheme.typography.headlineSmall,
            if (b.main || down) Court else Color.White, Modifier.fillMaxSize(),
        )
    }
}
