package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.Items
import kotlinx.serialization.json.JsonPrimitive

private val Gold = Color(0xFFFFD21F)
private val DeepGold = Color(0xFFFFB800)

/** What is written on the strip of a sport of turns. */
internal data class StripText(val title: String, val more: String)

/** [turn]: it is this player's turn. */
internal fun stripText(items: Items, sport: String, turn: Boolean, indonesian: Boolean): StripText {
    fun word(key: String): String = tell(key, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS) ?: key
    val name = itemsName(items, indonesian)
    val holds = items.held.isNotEmpty()
    val use = word(if (items.set) "turnSet" else "turnTap")
    return when {
        items.great -> StripText(word("${sport}_great"), word("${sport}_greatNow"))
        items.full -> StripText(word("full"), (if (turn) word("${sport}_raise") else word("turnWait")) + if (holds) "\n$name: $use" else "")
        items.set -> StripText("$name \u2713", use)
        holds -> StripText(name, "${itemsDo(items, indonesian, sport)}. $use")
        else -> StripText(word("none"), word("${sport}_noneMore"))
    }
}

/** Who sent what for this turn, or null. */
internal fun sentText(items: Items, indonesian: Boolean): String? {
    val sent = items.sent.distinct()
    if (sent.isEmpty()) return null
    val parts = mapOf("name" to JsonPrimitive(items.from), "item" to JsonPrimitive(sent[0]), "second" to JsonPrimitive(sent.getOrElse(1) { "" }))
    return tell(if (sent.size > 1) "sentYouTwo" else "sentYou", parts, indonesian, ITEM_WORDS)
}

/** In a sport of turns with items: what this player holds, in a strip above the rest. A press uses it in their turn, or keeps it after all. It is as high when it is empty, so that nothing below it moves. */
@Composable
fun TurnItem(items: Items, sport: String, turn: Boolean, onPress: () -> Unit) {
    val indonesian = LocalIndonesian.current
    val gold = items.full || items.great
    val ink = if (gold) Court else Color.White
    val colors = if (gold) listOf(Gold, DeepGold) else items.held.map { ITEM_COLORS[it] ?: CourtLight }.ifEmpty { listOf(CourtLight) }
    val shape = RoundedCornerShape(24.dp)
    val text = stripText(items, sport, turn, indonesian)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 92.dp)
            .background(Brush.horizontalGradient(if (colors.size > 1) colors else colors + colors), shape)
            .then(if (items.set || items.great) Modifier.border(6.dp, Ball, shape) else Modifier)
            .held(items.held.isEmpty(), onPress, {}).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        for (kind in items.held) ItemIcon(kind, tell(kind, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS) ?: kind, 44.dp, sport)
        Column(Modifier.weight(1f)) {
            Text(text.title, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.ExtraBold), color = ink)
            Text(text.more, style = MaterialTheme.typography.bodyMedium.copy(lineBreak = LineBreak.Heading), color = ink)
        }
    }
}

/** What a rival has sent for this turn. */
@Composable
fun SentItem(items: Items) {
    val text = sentText(items, LocalIndonesian.current) ?: return
    Text(text, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.ExtraBold), color = Warn, textAlign = TextAlign.Center)
}

/** The golden ball rolls, and this phone steers it: there is nothing to press. */
@Composable
fun SteerScreen() {
    val indonesian = LocalIndonesian.current
    fun word(key: String): String = tell(key, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS) ?: key
    Column(
        Modifier.fillMaxSize().background(Gold).systemBarsPadding().padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(28.dp, Alignment.CenterVertically),
    ) {
        Canvas(Modifier.size(200.dp)) {
            phone(-24f, 0.3f)
            phone(20f, 1f)
            val arc = Stroke(9.dp.toPx(), cap = StrokeCap.Round)
            for (from in listOf(-24f, 156f)) drawArc(Color(0xFFD1430B), from, 48f, false, style = arc)
        }
        Text(word("steer"), style = MaterialTheme.typography.displaySmall.copy(fontWeight = FontWeight.Black), color = Court, textAlign = TextAlign.Center)
        Text(word("steerMore"), style = MaterialTheme.typography.titleMedium, color = Court, textAlign = TextAlign.Center)
    }
}

private fun DrawScope.phone(turned: Float, alpha: Float) = rotate(turned) {
    val body = Size(size.width * 0.34f, size.height * 0.64f)
    val at = Offset((size.width - body.width) / 2, (size.height - body.height) / 2)
    val edge = body.width * 0.1f
    drawRoundRect(Color(0xFF1D2B45), at, body, CornerRadius(body.width * 0.2f), alpha = alpha)
    drawRoundRect(Color.White, at + Offset(edge, edge * 1.4f), Size(body.width - 2 * edge, body.height - 2.8f * edge), CornerRadius(body.width * 0.1f), alpha = alpha)
}
