package dev.phonetennis.controller.ui

import android.os.SystemClock
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.Move
import dev.phonetennis.controller.session.StripSender

/** The movement as a picture, or as a strip for a finger, and how far it is. */
@Composable
internal fun ColumnScope.Moving(move: Move, says: String?, touch: Boolean, left: Boolean, strip: StripSender) {
    says?.let { Fitted(it, MaterialTheme.typography.headlineMedium, OnCloth, Modifier.fillMaxWidth().height(84.dp)) }
    Canvas(Modifier.fillMaxWidth().height(16.dp)) {
        val r = CornerRadius(size.height / 2)
        drawRoundRect(OnCloth.copy(alpha = 0.25f), cornerRadius = r)
        drawRoundRect(AtOther, size = Size(size.width * move.k.toFloat().coerceIn(0f, 1f), size.height), cornerRadius = r)
    }
    if (move.job in JOBS) Box(Modifier.weight(1f).fillMaxWidth().clip(Round).background(OnCloth).padding(12.dp), Alignment.Center) { GuidePicture(move.job, left) }
    if (touch) key(move.job) { if (move.job == "doll") Squeeze(strip, Modifier.weight(1.8f)) else Strip(strip, liesAcross(move.job), Modifier.weight(1.8f)) }
}

/** The strip begins in the middle, and is told of each picture. */
@Composable
private fun Beat(strip: StripSender, at: (Float) -> Unit) {
    LaunchedEffect(strip) {
        strip.middle()
        while (true) withFrameNanos {
            strip.tick(SystemClock.elapsedRealtimeNanos() / 1e6)
            at(strip.at.toFloat())
        }
    }
}

/** The whole of it is pressed, and held: a doll that is squeezed. */
@Composable
private fun Squeeze(strip: StripSender, modifier: Modifier) {
    var at by remember { mutableFloatStateOf(0f) }
    Beat(strip) { at = it }
    Canvas(
        modifier.fillMaxWidth().clip(Round).background(OnCloth.copy(alpha = 0.18f)).pointerInput(strip) {
            awaitEachGesture {
                val c = awaitFirstDown()
                c.consume()
                strip.drag(1.0)
                do { val e = awaitPointerEvent() } while (e.changes.any { it.pressed })
                strip.letGo()
            }
        },
    ) {
        val most = size.minDimension / 2 - 10.dp.toPx()
        drawCircle(OnCloth.copy(alpha = 0.35f), most, style = Stroke(6.dp.toPx()))
        drawCircle(OnCloth, most * (0.86f - 0.3f * at.coerceIn(0f, 1f)))
        drawCircle(Cloth, 10.dp.toPx())
    }
}

/** A finger here does what the phone should: up is forward, down is back; or, [across], to either side. */
@Composable
private fun Strip(strip: StripSender, across: Boolean, modifier: Modifier) {
    /** From -1 to 1, as the strip has it. */
    var at by remember { mutableFloatStateOf(0f) }
    Beat(strip) { at = it }
    fun DrawScope.place(k: Float): Offset {
        val edge = 40.dp.toPx() // as far as the knob gets
        return if (across) Offset(size.width / 2 + k * (size.width / 2 - edge), size.height / 2) else Offset(size.width / 2, size.height / 2 - k * (size.height / 2 - edge))
    }
    Canvas(
        modifier.fillMaxWidth().clip(Round).background(OnCloth.copy(alpha = 0.18f)).pointerInput(strip, across) {
            awaitEachGesture {
                var c = awaitFirstDown()
                while (c.pressed) {
                    c = awaitPointerEvent().changes.find { it.id == c.id } ?: break
                    val by = c.positionChange()
                    val long = (if (across) size.width else size.height) / 2 - 40.dp.toPx()
                    strip.drag((if (across) by.x else -by.y) / long.toDouble().coerceAtLeast(1.0))
                    c.consume()
                }
                strip.letGo()
            }
        },
    ) {
        drawLine(OnCloth.copy(alpha = 0.35f), place(-1f), place(1f), 10.dp.toPx(), StrokeCap.Round)
        drawCircle(OnCloth, 34.dp.toPx(), place(at))
        drawCircle(Cloth, 8.dp.toPx(), place(at))
    }
}

/** What a card or a magnifier told, over the whole screen, until it is tapped. */
@Composable
internal fun Telling(told: Told, word: (String) -> String, onTap: () -> Unit) {
    val card = told.job == "card"
    val ink = if (card) OnCloth else Cream
    Column(
        Modifier.fillMaxSize().background(if (card) Cream else Deep).clickable(remember { MutableInteractionSource() }, indication = null, onClick = onTap).padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        val where = if (told.shell.place == 1) word("inChamber") else word("shellNo").replace("{n}", "${told.shell.place}")
        Fitted(where, MaterialTheme.typography.headlineLarge, ink, Modifier.fillMaxWidth().weight(1f), Alignment.BottomCenter)
        Box(Modifier.weight(3f).fillMaxWidth(), Alignment.Center) {
            Canvas(Modifier.fillMaxSize()) {
                // The card has a frame, the magnifier a ring.
                if (card) drawRoundRect(OnCloth.copy(alpha = 0.3f), cornerRadius = CornerRadius(24.dp.toPx()), style = Stroke(4.dp.toPx()))
                else drawCircle(Cloth, size.minDimension / 2 - 8.dp.toPx(), style = Stroke(14.dp.toPx()))
            }
            Shell(told.shell.kind, null, Modifier.fillMaxHeight(0.62f).aspectRatio(0.55f))
        }
        Fitted(word("k_${told.shell.kind}"), MaterialTheme.typography.displayMedium, if (card) shellColor(told.shell.kind) else ink, Modifier.fillMaxWidth().weight(1f), Alignment.TopCenter)
    }
}
