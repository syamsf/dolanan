package dev.phonetennis.controller.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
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
    "none" to ("No item yet" to "Belum ada item"),
    "noneMore" to ("Hit the shuttle through the yellow box" to "Pukul kok menembus kotak kuning"),
    "tap" to ("Tap here or a volume key: your next hit uses it" to "Ketuk di sini atau tombol volume: dipakai pukulan berikutnya"),
    "set" to ("Your next hit uses it. Tap to keep it." to "Dipakai pukulan berikutnya. Ketuk untuk menyimpannya."),
    "serve" to ("Swing to serve" to "Ayunkan untuk servis"),
    "drop" to ("Hold for drop shot" to "Tahan untuk drop shot"),
    "dropping" to ("Drop shot" to "Drop shot"),
    "full" to ("Full power!" to "Tenaga penuh!"),
    "raise" to ("Hold it straight up until it buzzes" to "Angkat tegak lurus sampai bergetar"),
    "great" to ("Great shot: swing!" to "Pukulan dahsyat: ayunkan!"),
)

private val COLORS = mapOf("fire" to Color(0xFFC2320F), "wind" to Color(0xFF0F7F7B), "twin" to Color(0xFF6B3FA0), "glue" to Color(0xFF47701A))

/** What these are called: one, or a mix. */
internal fun itemsName(items: Items, indonesian: Boolean): String {
    fun word(key: String): String = tell(key, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS) ?: key
    return items.mix?.let(::word) ?: items.held.joinToString(" + ", transform = ::word).ifEmpty { word("none") }
}

/** The upper half of the screen in a match with items: what this player's side holds, and a press has the next hit use it. */
@Composable
fun ItemButton(items: Items, state: ToPhone.State, onPress: () -> Unit, modifier: Modifier) {
    val indonesian = LocalIndonesian.current
    fun word(key: String): String = tell(key, emptyMap<String, JsonPrimitive>(), indonesian, ITEM_WORDS) ?: key
    val gold = items.full
    val ink = if (gold) Court else Color.White
    val colors = if (gold) listOf(Color(0xFFFFD21F), Color(0xFFFFB800)) else items.held.map { COLORS[it] ?: CourtLight }.ifEmpty { listOf(CourtLight) }
    val shape = RoundedCornerShape(28.dp)
    Box(modifier.fillMaxWidth().fillMaxHeight(0.5f).systemBarsPadding().padding(24.dp)) {
        Column(
            Modifier.fillMaxSize()
                .background(Brush.horizontalGradient(if (colors.size > 1) colors else colors + colors), shape)
                .then(if (items.set || items.great) Modifier.border(8.dp, Ball, shape) else Modifier)
                .held(items.held.isEmpty(), onPress, {}).padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.SpaceEvenly,
        ) {
            Text(state.score, style = MaterialTheme.typography.titleLarge, color = ink, textAlign = TextAlign.Center)
            Text(if (gold) word("full") else itemsName(items, indonesian), style = MaterialTheme.typography.displaySmall, color = ink, textAlign = TextAlign.Center)
            if (gold && items.held.isNotEmpty()) Text(itemsName(items, indonesian) + if (items.set) " \u2713" else "", style = MaterialTheme.typography.titleLarge, color = ink, textAlign = TextAlign.Center)
            Text(
                state.banner ?: word(if (state.prompt != null) "serve" else if (items.great) "great" else if (gold) "raise" else if (items.held.isEmpty()) "noneMore" else if (items.set) "set" else "tap"),
                style = MaterialTheme.typography.titleMedium, color = ink, textAlign = TextAlign.Center,
            )
        }
    }
}
