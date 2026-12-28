package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.Ask
import dev.phonetennis.controller.protocol.Good
import dev.phonetennis.controller.protocol.Stall
import kotlinx.serialization.json.JsonPrimitive

/** The leather a charm is cut from. */
private val Leather = Color(0xFFA8362A)

/** Drawn on a square of 100: the same as on the laptop (src/games/shell/render/charms.ts). */
internal val CHARM_ICONS = mapOf(
    "kendang" to "M22 34h56l8 16-8 16H22l-8-16zM36 34l-6 32M64 34l6 32",
    "kentongan" to "M38 12h24v70q-12 10-24 0zM47 28h6v38h-6z",
    "kelereng" to "M34 66a15 15 0 1 1 .1 0M68 72a12 12 0 1 1 .1 0M58 36a11 11 0 1 1 .1 0",
    "kerupuk" to "M50 14c18-6 34 10 30 28 10 18-8 40-28 36-22 8-40-10-34-30-8-20 14-38 32-34M40 40h4M60 36h4M54 58h4M36 58h4",
    "angklung" to "M18 22h64M30 22v52M30 74h14V34M58 22v40h16V30M22 82h58",
    "kunang" to "M50 40a13 13 0 1 1-.1 0M50 38L38 22M50 38l12-16M37 52L16 40M63 52l21-12M34 72l-12 10M66 72l12 10",
    "payon" to "M10 52l40-32 40 32M22 48v36M78 48v36M22 62h56",
    "gong" to "M50 20a30 30 0 1 1-.1 0M50 41a9 9 0 1 1-.1 0M20 12h60",
    "celengan" to "M22 54q0-22 28-22 24 0 28 18l8 4v10l-9 4-5 14h-9l-2-8H42l-2 8h-9l-4-13q-5-5-5-15zM34 34l-6-12 16 8M44 26h16M70 48h.1M22 52q-10-2-8-12",
    "batik" to "M18 18h64v64H18zM50 18l32 32-32 32-32-32zM50 36l14 14-14 14-14-14zM50 50h.1",
    "keranjang" to "M18 46h64l-9 38H27zM28 46a22 30 0 0 1 44 0M23 60h54M26 72h48M42 46l3 38M58 46l-3 38",
    "payung" to "M12 50q38-62 76 0zM50 14v64q0 10 10 8M32 50q18-30 36 0",
    "korek" to "M46 86V44h8v42zM50 12q16 18 0 32-16-14 0-32",
    "sisa" to "M28 16h44l-7 68H35zM33 66q8-6 17 0t16 0M58 56l14-48",
    "cermin" to "M50 10a23 25 0 1 1-.1 0M50 60v28M42 88h16M40 34l12-12M42 46l20-20",
)
private const val LAMP = "M5 15h14q-1 5-7 5t-7-5M12 15v-2M12 12q-4-3 0-9 4 6 0 9"

/** A sentence with a number in it. */
private typealias Words = (key: String, n: Long?) -> String
internal fun numbered(indonesian: Boolean): (String, Long?) -> String = { key, n -> tell(key, if (n == null) emptyMap() else mapOf("n" to JsonPrimitive(n), "p" to JsonPrimitive(n)), indonesian) ?: key }

/** Points, what is for sale, one's own charms, and what can be done about the one that is picked. */
@Composable
internal fun ColumnScope.AtStall(stall: Stall, l: StallLayout, say: String?, word: Words, choose: (String) -> Unit) {
    // "good:<id>" or "own:<place>", as the laptop is told.
    var picked by remember { mutableStateOf<String?>(null) }
    fun pick(what: String?) {
        picked = what
        choose(what ?: "none")
    }
    Row(Modifier.fillMaxWidth().height(StallLayout.POINTS.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
        Fitted(word("pot", null), MaterialTheme.typography.titleMedium, Cream, Modifier.weight(1f).fillMaxHeight(), Alignment.CenterStart)
        Fitted(word("number", stall.points), MaterialTheme.typography.headlineLarge, Cloth, Modifier.weight(2f).fillMaxHeight(), Alignment.CenterEnd)
    }
    Fitted(say ?: "", MaterialTheme.typography.titleLarge, Cloth, Modifier.fillMaxWidth().height(l.say.dp))
    Row(Modifier.fillMaxWidth().height(l.goodHigh.dp), Arrangement.spacedBy(l.gap.dp, Alignment.CenterHorizontally)) {
        for (g in stall.goods) {
            val name = nameOf(g)
            val price = if (g.sold) word("sold", null) else if (g.price == 0L) word("free", null) else word("number", g.price)
            Ware(iconOf(g), word(name, null), price, picked == "good:${g.id}", g.sold || g.no != null, g.kind == "charm", Modifier.width(l.goodWide.dp).fillMaxHeight()) { pick("good:${g.id}") }
        }
    }
    if (stall.own.isNotEmpty()) Fitted(word("yourCharms", null), MaterialTheme.typography.titleSmall, Faint, Modifier.fillMaxWidth().height(StallLayout.LABEL.dp))
    if (stall.own.isNotEmpty()) Row(Modifier.fillMaxWidth().height(l.ownHigh.dp), Arrangement.spacedBy(l.gap.dp, Alignment.CenterHorizontally)) {
        stall.own.forEachIndexed { i, own -> Ware(iconOf(own.what), "${word("yourCharms", null)}: ${word(own.what, null)}", null, picked == "own:$i", false, true, Modifier.width(l.goodWide.dp).fillMaxHeight()) { pick("own:$i") } }
    }
    val good = stall.goods.find { "good:${it.id}" == picked }
    val at = picked?.takeIf { it.startsWith("own:") }?.drop(4)?.toIntOrNull()
    val own = at?.let { stall.own.getOrNull(it) }
    Column(Modifier.fillMaxWidth().height(l.foot.dp), Arrangement.spacedBy(l.gap.dp)) {
        when {
            good != null -> {
                Told(word(nameOf(good), null), why(good, stall, word) ?: (word("${nameOf(good)}_", null) + if (good.kind == "item") " " + word("itemNext", null) else ""))
                if (!good.sold && good.no == null) Buttons {
                    Big(if (good.price == 0L) word("takeIt", null) else word("buy", good.price), Cloth, OnCloth) { choose("buy"); picked = null }
                }
            }
            own != null -> {
                Told(word(own.what, null), word("${own.what}_", null))
                Buttons {
                    Big("\u2190", if (at > 0) Raised else Deep, Cream, word("toLeft", null), 0.6f) { if (at > 0) { choose("left"); picked = "own:${at - 1}" } }
                    Big("\u2192", if (at < stall.own.size - 1) Raised else Deep, Cream, word("toRight", null), 0.6f) { if (at < stall.own.size - 1) { choose("right"); picked = "own:${at + 1}" } }
                    Big(word("sell", own.sell), Leather, Color.White) { choose("sell"); picked = null }
                }
            }
            else -> Fitted(word(if (stall.own.size > 1) "orderNote" else "stallHint", null), MaterialTheme.typography.titleMedium, Faint, Modifier.fillMaxWidth().weight(1f))
        }
    }
    Spacer(Modifier.height((l.apart - 2 * l.gap).dp))
    Row(Modifier.fillMaxWidth().height(StallLayout.BUTTON.dp), Arrangement.spacedBy(12.dp)) {
        Big("${word("fresh", null)} ${word("number", stall.fresh)}", if (stall.points < stall.fresh) Deep else Raised, if (stall.points < stall.fresh) Faint else Cream) { picked = null; choose("fresh") }
        Big(word("leave", null), Cream, OnCloth) { choose("leave") }
    }
}

/** Home with so many points, or on for double: both as large as can be, and well apart. */
@Composable
internal fun ColumnScope.HomeOrOn(ask: Ask, say: String?, word: Words, choose: (String) -> Unit) {
    Fitted(word("winNight", null), MaterialTheme.typography.displaySmall, Cloth, Modifier.fillMaxWidth().height(64.dp))
    Fitted(say ?: "", MaterialTheme.typography.titleLarge, Cream, Modifier.fillMaxWidth().weight(1f))
    Row(Modifier.fillMaxWidth().height(104.dp)) { Big(word("goHome", ask.points), Cloth, OnCloth) { choose("home") } }
    Spacer(Modifier.height(8.dp))
    Row(Modifier.fillMaxWidth().height(104.dp)) { Big(word("goOnNight", null), Leather, Color.White) { choose("on") } }
}

private fun nameOf(g: Good): String = if (g.kind == "lamp") "lampGood" else g.what
/** Why it cannot be had, if it cannot. */
private fun why(g: Good, stall: Stall, word: Words): String? = when {
    g.sold -> word("sold", null)
    g.no == null -> null
    else -> word(g.no, g.price - stall.points)
}
private class Icon(val path: String, val square: Float)
private fun iconOf(what: String): Icon = CHARM_ICONS[what]?.let { Icon(it, 100f) } ?: Icon(ICONS[what] ?: UNKNOWN, 24f)
private fun iconOf(g: Good): Icon = if (g.kind == "lamp") Icon(LAMP, 24f) else iconOf(g.what)

@Composable
private fun Ware(icon: Icon, name: String, price: String?, open: Boolean, faded: Boolean, charm: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val path = remember(icon.path) { PathParser().parsePathString(icon.path).toPath() }
    val strong = if (faded && !open) 0.45f else 1f
    Column(
        modifier.clip(RoundedCornerShape(12.dp)).background((if (open) Cloth else if (charm) Leather else Raised).copy(alpha = if (faded && !open) 0.6f else 1f)).clickable(onClick = onClick)
            .semantics { contentDescription = name }.padding(4.dp),
        Arrangement.Center, Alignment.CenterHorizontally,
    ) {
        val ink = (if (open) OnCloth else Cloth).copy(alpha = strong)
        Canvas(Modifier.size(38.dp)) {
            val k = size.width / icon.square
            scale(k, k, Offset.Zero) { drawPath(path, ink, style = Stroke(1.8f * icon.square / 24f, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
        }
        price?.let { Fitted(it, MaterialTheme.typography.titleMedium, (if (open) OnCloth else Cream).copy(alpha = strong), Modifier.weight(1f).fillMaxWidth()) }
    }
}

@Composable
private fun ColumnScope.Told(name: String, text: String) {
    Fitted(name, MaterialTheme.typography.headlineSmall, Cloth, Modifier.fillMaxWidth().height(28.dp))
    Fitted(text, MaterialTheme.typography.titleLarge, Cream, Modifier.fillMaxWidth().weight(1f))
}

@Composable
private fun Buttons(content: @Composable RowScope.() -> Unit) = Row(Modifier.fillMaxWidth().height(StallLayout.BUTTON.dp), Arrangement.spacedBy(8.dp), content = content)

@Composable
private fun RowScope.Big(text: String, back: Color, ink: Color, said: String? = null, wide: Float = 1f, onClick: () -> Unit) {
    Fitted(
        text, MaterialTheme.typography.titleLarge, ink,
        Modifier.weight(wide).fillMaxHeight().clip(Round).background(back).clickable(onClick = onClick).semantics { said?.let { contentDescription = it } }.padding(horizontal = 8.dp),
    )
}
