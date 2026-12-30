package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.protocol.Items
import dev.phonetennis.controller.protocol.ToPhone
import kotlinx.serialization.json.JsonPrimitive

/** What is said in a match with items, in English and Indonesian. */
internal val ITEM_WORDS: Map<String, Pair<String, String>> = mapOf(
    "fire" to ("Fire" to "Api"),
    "wind" to ("Wind" to "Angin"),
    "twin" to ("Twin" to "Kembar"),
    "glue" to ("Glue" to "Lem"),
    "meteor" to ("Meteor" to "Meteor"),
    "storm" to ("Storm" to "Badai"),
    "trap" to ("Trap" to "Jebakan"),
    "mirage" to ("Mirage" to "Fatamorgana"),
    // What each does, as in the guide on the big screen.
    "fireDoes" to ("The shuttle flies much faster" to "Kok terbang jauh lebih cepat"),
    "windDoes" to ("The shuttle swerves on its way" to "Kok berbelok-belok di udara"),
    "twinDoes" to ("A false shuttle flies along" to "Kok palsu ikut terbang"),
    "glueDoes" to ("Their feet stick: weak hits after a run" to "Kaki lawan lengket, pukulannya lemah"),
    "meteorDoes" to ("The fastest of all" to "Paling cepat"),
    "stormDoes" to ("Two false ones, and all swerve" to "Dua kok palsu, semua berbelok"),
    "trapDoes" to ("Fast, and their feet stick" to "Cepat, dan lawan lengket"),
    "mirageDoes" to ("Two false ones, for longer" to "Dua kok palsu, lebih lama"),
    "bothDo" to ("Both work at once" to "Keduanya bekerja bersamaan"),
    "greatDoes" to ("Your opponent gets only one chance to answer" to "Lawan hanya dapat satu kesempatan untuk membalas"),
    "none" to ("No item yet" to "Belum ada item"),
    "noneMore" to ("Hit the shuttle through the yellow box" to "Pukul kok menembus kotak kuning"),
    "tap" to ("Tap here or press a volume key, then hit" to "Ketuk di sini atau tombol volume, lalu pukul"),
    "set" to ("Your next hit uses it. Tap to keep it." to "Dipakai pukulan berikutnya. Ketuk untuk menyimpannya."),
    "serve" to ("Swing to serve" to "Ayunkan untuk servis"),
    "drop" to ("Hold for drop shot" to "Tahan untuk drop shot"),
    "dropping" to ("Drop shot" to "Drop shot"),
    "full" to ("Full power!" to "Tenaga penuh!"),
    "raise" to ("Hold it straight up until it buzzes" to "Angkat tegak lurus sampai bergetar"),
    "great" to ("Great shot: swing!" to "Pukulan dahsyat: ayunkan!"),
)

internal val ITEM_COLORS = mapOf("fire" to Color(0xFFC2320F), "wind" to Color(0xFF0F7F7B), "twin" to Color(0xFF6B3FA0), "glue" to Color(0xFF47701A))

/** A part of an icon, on 24 by 24: filled, or a line so wide. */
internal class IconPart(val path: String, val alpha: Float = 1f, val line: Float? = null)

/** The icons of the big screen (style.css), in white on the colour of each. */
internal val ITEM_ICONS: Map<String, List<IconPart>> = mapOf(
    "fire" to listOf(IconPart("M12.6 3c.7 3-1.2 4.3-2.5 6-.4-.9-.7-1.5-1.5-2.1C6.600 9.200 6 11.200 6 13.200 6 17 8.700 20 12 20s6-2.900 6-6.500c0-4.200-3.600-6.300-5.400-10.500zM12 18.200c-1.700 0-2.900-1.300-2.900-2.900 0-1.700 1.500-2.500 2.600-4.300 1.500 1.400 3.200 2.600 3.200 4.400 0 1.600-1.200 2.800-2.900 2.800z")),
    "wind" to listOf(IconPart("M3 9h11a3 3 0 1 0-3-3M3 14h14a3 3 0 1 1-3 3", line = 2.6f)),
    "twin" to listOf(IconPart("M3 6h7l-1.8 8h-3.4zM4.2 16.5a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0z"), IconPart("M14 6h7l-1.8 8h-3.4zM15.2 16.5a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0z", alpha = 0.55f)),
    "glue" to listOf(IconPart("M4 5h16v5c0 1.5-2.5 1.5-2.5 0 0 4-3 4-3 .5 0 11-4.5 11-4.5 0 0 3-3 3-3 0 0 1.5-3 1.5-3-.5z")),
)

@Composable
private fun ItemIcon(kind: String, name: String, size: Dp) {
    val parts = remember(kind) { ITEM_ICONS[kind].orEmpty().map { it to PathParser().parsePathString(it.path).toPath() } }
    // A white edge: it stands on its own colour.
    Canvas(Modifier.size(size).background(ITEM_COLORS[kind] ?: CourtLight, CircleShape).border(2.dp, Color.White, CircleShape).padding(6.dp).semantics { contentDescription = name }) {
        scale(this.size.minDimension / 24f, Offset.Zero) {
            for ((part, path) in parts) drawPath(path, Color.White, part.alpha, if (part.line == null) Fill else Stroke(part.line, cap = StrokeCap.Round))
        }
    }
}

/** What these are called: one, or a mix. */
internal fun itemsName(items: Items, indonesian: Boolean): String {
    fun word(key: String): String = tell(key, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS) ?: key
    return items.mix?.let(::word) ?: items.held.joinToString(" + ", transform = ::word).ifEmpty { word("none") }
}

/** What they do; null when there are none. */
internal fun itemsDo(items: Items, indonesian: Boolean): String? {
    fun word(key: String): String? = tell(key, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS)
    return items.mix?.let { word(it + "Does") } ?: if (items.held.size > 1) word("bothDo") else items.held.firstOrNull()?.let { word(it + "Does") }
}

/** The upper half of the screen in a match with items: what this player's side holds, and a press has the next hit use it. */
@Composable
fun ItemButton(items: Items, state: ToPhone.State, onPress: () -> Unit, modifier: Modifier) {
    val indonesian = LocalIndonesian.current
    fun word(key: String): String = tell(key, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS) ?: key
    val gold = items.full
    val ink = if (gold) Court else Color.White
    val colors = if (gold) listOf(Color(0xFFFFD21F), Color(0xFFFFB800)) else items.held.map { ITEM_COLORS[it] ?: CourtLight }.ifEmpty { listOf(CourtLight) }
    val shape = RoundedCornerShape(28.dp)
    // Only the bars at the top and the sides are near it. What is left of a small phone, or with large letters, holds less.
    BoxWithConstraints(modifier.fillMaxWidth().fillMaxHeight(0.5f).windowInsetsPadding(WindowInsets.systemBars.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)).padding(24.dp)) {
        val small = maxHeight < 250.dp * LocalDensity.current.fontScale
        Column(
            Modifier.fillMaxSize()
                .background(Brush.horizontalGradient(if (colors.size > 1) colors else colors + colors), shape)
                .then(if (items.set || items.great) Modifier.border(8.dp, Ball, shape) else Modifier)
                .held(items.held.isEmpty(), onPress, {}).padding(if (small) 10.dp else 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.SpaceEvenly,
        ) {
            Text(state.score, style = MaterialTheme.typography.titleLarge, color = ink, textAlign = TextAlign.Center)
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(if (small) 2.dp else 6.dp)) {
                if (items.held.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { for (kind in items.held) ItemIcon(kind, word(kind), if (small) 32.dp else 44.dp) }
                Text(if (gold) word("full") else itemsName(items, indonesian), style = if (small) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.displaySmall, color = ink, textAlign = TextAlign.Center)
                // With the great shot ready its own words come first; what is held is there as icons and by name.
                val more = if (gold) (if (items.held.isEmpty()) word("greatDoes") else itemsName(items, indonesian) + if (items.set) " \u2713" else "") else itemsDo(items, indonesian) ?: word("noneMore")
                Text(more, style = MaterialTheme.typography.titleMedium.copy(lineBreak = LineBreak.Heading), color = ink, textAlign = TextAlign.Center)
            }
            // Holding nothing there is nothing to do here.
            val now = state.banner ?: if (state.prompt != null) word("serve") else if (items.great) word("great") else if (gold) word("raise") else if (items.held.isEmpty()) null else word(if (items.set) "set" else "tap")
            Text(now.orEmpty(), style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.ExtraBold, lineBreak = LineBreak.Heading), color = ink, textAlign = TextAlign.Center)
        }
    }
}
