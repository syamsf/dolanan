package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.isOutOfBounds
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.session.TablePress

/** Shoots after a finger was on it for a while; a ring round it says how long it still takes. */
@Composable
internal fun Trigger(title: String, says: String, color: Color, slot: Int, modifier: Modifier, onFire: () -> Unit) {
    val fire by rememberUpdatedState(onFire)
    val press = remember(slot) { TablePress { fire() } }
    var down by remember(slot) { mutableStateOf(false) }
    var k by remember(slot) { mutableFloatStateOf(0f) }
    LaunchedEffect(press, down) {
        k = 0f
        while (down) withFrameNanos { k = press.tick(it / 1_000_000) }
    }
    Box(
        modifier.clip(Round).background(color).pointerInput(press) {
            awaitEachGesture {
                awaitFirstDown()
                // The clock of the pictures, which the press is asked by.
                press.down(System.nanoTime() / 1_000_000)
                down = true
                try {
                    while (true) {
                        val event = awaitPointerEvent()
                        // One that slides off, or that Android takes away for a gesture of its own, does not shoot.
                        if (event.changes.any { it.isConsumed || it.isOutOfBounds(size, extendedTouchPadding) } || event.changes.none { it.pressed }) break
                    }
                } finally {
                    press.up()
                    down = false
                }
            }
        },
        Alignment.Center,
    ) {
        Canvas(Modifier.matchParentSize()) {
            val w = 10.dp.toPx()
            val box = Size(size.width - w, size.height - w)
            val path = Path().apply {
                addRoundRect(RoundRect(Rect(Offset(w / 2, w / 2), box), CornerRadius(14.dp.toPx())))
            }
            val all = PathMeasure().apply { setPath(path, true) }
            val part = Path()
            if (k > 0f && all.getSegment(0f, all.length * k, part, true)) drawPath(part, Cloth, style = Stroke(w, cap = StrokeCap.Round))
        }
        Column(Modifier.matchParentSize().padding(14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Fitted(title, MaterialTheme.typography.displaySmall, Color.White, Modifier.weight(1f).fillMaxWidth(), Alignment.BottomCenter)
            Fitted(says, MaterialTheme.typography.titleLarge, Color.White, Modifier.weight(1.1f).fillMaxWidth(), Alignment.TopCenter, FontWeight.Medium)
        }
    }
}
