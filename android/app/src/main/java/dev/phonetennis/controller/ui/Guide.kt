package dev.phonetennis.controller.ui

import android.animation.ValueAnimator
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** One part of a picture: kind (0 line, 1 shape, 2 dot), colour, opacity, line width, then its numbers. */
typealias GuidePart = FloatArray

@Serializable
class GuideClip(val ms: Int, /** the moment that says most, for a still picture */ val best: Float, val frames: List<List<GuidePart>>) {
    /** The picture at [t], 0..1 of a round. From one frame to the next only the numbers change, so what is between is in between. */
    fun at(t: Float): List<GuidePart> {
        val f = (t - kotlin.math.floor(t)) * frames.size
        val i = f.toInt().coerceAtMost(frames.size - 1)
        val a = frames[i]
        val b = frames[(i + 1) % frames.size]
        val k = f - i
        return a.mapIndexed { n, p -> FloatArray(p.size) { if (it < 2) p[it] else p[it] + (b[n][it] - p[it]) * k } }
    }
}

/** The moving pictures the laptop's lobby shows too, written by `npm run guide` from src/core/guide/clips.ts. */
@Serializable
class GuideFile(val w: Float, val h: Float, val clips: Map<String, GuideClip>)

fun parseGuide(text: String): GuideFile = Json.decodeFromString(GuideFile.serializer(), text)

/** By the colour numbers of clips.ts, for the dark background: ink, shirt, skin, phone, screen, ghost, hit, lens. */
private val PAINT = listOf(
    Color(0xFFB8C7BF), Color(0xFF3D8BFF), Color(0xFFE0A578), Color(0xFFF2F7F4),
    Color(0xFF2B6E8F), Color(0xFF8FB3A2), Ball, Color(0xFF4A5C54),
)

private fun DrawScope.part(p: GuidePart, path: Path) {
    if (p[2] <= 0f) return
    val color = PAINT[p[1].toInt()]
    if (p[0] == 2f) {
        drawCircle(color, p[6], Offset(p[4], p[5]), p[2])
        return
    }
    path.rewind()
    for (i in 4 until p.size - 1 step 2) if (i == 4) path.moveTo(p[i], p[i + 1]) else path.lineTo(p[i], p[i + 1])
    if (p[0] == 1f) {
        path.close()
        drawPath(path, color, p[2])
    }
    if (p[3] > 0f) drawPath(path, color, p[2], Stroke(p[3], cap = StrokeCap.Round, join = StrokeJoin.Round))
}

/** Read once: each movement at the table begins with a picture at once. */
private var read: GuideFile? = null

/** Plays [clip] over and over; [mirrored] for the left hand. A still picture where animations are turned off. */
@Composable
fun GuidePicture(clip: String, mirrored: Boolean) {
    val context = LocalContext.current
    val file by produceState(read) {
        value = read ?: withContext(Dispatchers.Default) {
            parseGuide(context.resources.openRawResource(R.raw.guide).bufferedReader().use { it.readText() })
        }.also { read = it }
    }
    val moves = remember { ValueAnimator.areAnimatorsEnabled() }
    var ms by remember(clip) { mutableLongStateOf(0L) }
    LaunchedEffect(clip, moves) {
        if (!moves) return@LaunchedEffect
        val from = withFrameNanos { it }
        while (true) withFrameNanos { ms = (it - from) / 1_000_000 }
    }
    val path = remember { Path() }
    Canvas(Modifier.widthIn(max = 340.dp).aspectRatio(220f / 170f).clipToBounds()) {
        val f = file ?: return@Canvas
        val c = f.clips[clip] ?: return@Canvas
        val k = size.width / f.w
        scale(if (mirrored) -1f else 1f, 1f) {
            scale(k, k, Offset.Zero) {
                for (p in c.at(if (moves) ms.toFloat() / c.ms else c.best)) part(p, path)
            }
        }
    }
}
