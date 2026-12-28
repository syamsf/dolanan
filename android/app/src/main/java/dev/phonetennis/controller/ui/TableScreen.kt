package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.AppViewModel
import dev.phonetennis.controller.protocol.Item
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.Table
import dev.phonetennis.controller.protocol.ToPhone
import kotlinx.coroutines.delay
import kotlinx.serialization.json.JsonPrimitive

internal val Deep = Color(0xFF1D1648)
internal val Lit = Color(0xFF33245F)
internal val Raised = Color(0xFF4A3A86)
internal val Cloth = Color(0xFFFFCF7A)
internal val OnCloth = Color(0xFF2A1238)
internal val Cream = Color(0xFFFBF3E4)
internal val Faint = Color(0xFFC3B8E4)
private val Flame = Color(0xFFFFB340)
internal val AtOther = Color(0xFFC9382B)
private val AtSelf = Color(0xFF2F5FC4)
/** Of the cloth over a trap. */
private val Wine = Color(0xFF7A2230)
internal val Round = RoundedCornerShape(18.dp)

/** Drawn on a square of 24, and what stands for a thing this app does not know yet. */
internal val ICONS = mapOf(
    "magnifier" to "M10 4a6 6 0 1 1-.1 0M14.5 14.5 20 20",
    "tea" to "M6 4h12l-2 17H8zM7 10h10M9.5 12.5h2.5v2.5H9.500zM13 15h2v2h-2z",
    "matches" to "M4 9h16v10H4zM8 9V4M12 9V3M16 9V4",
    "saw" to "M3 9h13l5 3v4h-5l-13-2zM5 14v2M8 14.5v2M11 15v2",
    "cuffs" to "M6 10.5a4.5 4.5 0 1 1-.1 0M18 10.5a4.5 4.5 0 1 1-.1 0M6.5 7.5l1.8-1.9M11 4.5h2M15.7 5.600l1.800 1.900",
    "coin" to "M12 4a8 8 0 1 1-.1 0M9 12h6M12 9v6",
    "card" to "M7 3h10v18H7zM12 7.500l2.700 4.500-2.700 4.500-2.700-4.500z",
    "glove" to "M8.500 21v-4L4 12.500l1.800-1.800 2.700 2.300V5.500h2.700V11V3.500h2.700V11V5h2.700v7V8H19v8l-2 5z",
    "remedy" to "M10 3h4v4.500l3.500 4V21h-11v-9.500l3.500-4zM6.500 14h11M10 17.500h4",
    "mirror" to "M10 4a6.5 6.5 0 1 1-.1 0M14 16l5 5M7 9l3-2",
    "cracker" to "M4 10h16v9H4zM8 10v9M12 10v9M16 10v9M12 10q0-4 4-4t3-3",
    "driver" to "M14 4l6 6-5 4-5-5zM12 12l-8 8M4 20l1-3",
    "shaker" to "M7 7h10l-1 14H8zM6 4h12v3H6zM10 11l3 2M10 16l4-2",
    "spare" to "M8 9q0-5 4-6 4 1 4 6v8H8zM7 17h10v4H7zM19 4v6M16 7h6",
    "oil" to "M10 3h4v4q4 2 4 6v8H6v-8q0-4 4-6zM6 14h12",
    "dice" to "M4 4h16v16H4zM8 8h.01M16 16h.01M12 12h.01M16 8h.01M8 16h.01",
    "bag" to "M6 9h12l2 12H4zM8 9V4q2-2 3 1v4M16 9V4q-2-2-3 1v4",
    "carbon" to "M4 7h12v13H4zM8 7V4h12v13h-4M7 11h6M7 14h6",
    "chili" to "M8 8h8v13H8zM9 4h6l1 4H8zM11 6h.01M13 6h.01M8 13h8",
    "doll" to "M12 3a4 4 0 1 1-.1 0M8 12h8l1 6H7zM8 13l-4 3M16 13l4 3M10 18v3M14 18v3M11 7h.01M13 7h.01",
    "bell" to "M12 4v2M7 16q1-1.500 1-5a4 4 0 0 1 8 0q0 3.500 1 5zM10.500 18.500a1.500 1.500 0 0 0 3 0",
    "chalk" to "M4 17L15 6l3 3L7 20zM4 17l-1 4 4-1M13 20h8",
)
internal const val UNKNOWN = "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"
/** The movements it has a picture of. */
internal val JOBS = setOf(
    "saw", "pump", "magnifier", "tea", "matches", "flame", "cuffs", "coin", "card", "glove", "remedy",
    "mirror", "cracker", "driver", "shaker", "spare", "oil", "dice", "bag", "carbon", "chili", "doll", "chalk", "bell",
)
private const val TELL_MS = 2500L
/** So many seconds are not many any more. */
internal const val LATE = 5

/** For a game at a table: in your turn your things and the trigger, then the movement to make; between rounds the stall; and else nothing to do. */
@Composable
fun TableScreen(vm: AppViewModel, state: ToPhone.State, table: Table) {
    val indonesian by vm.indonesian.collectAsState()
    val touchOnly by vm.touchOnly.collectAsState()
    val left by vm.leftHanded.collectAsState()
    val leaving = backTwice(vm::leave)
    fun word(key: String): String = tell(key, emptyMap(), indonesian) ?: key
    fun choose(what: String) = vm.session.send(PhoneMsg.Choose(what))
    val move = table.move.takeIf { table.`do` == "move" }
    val choosing = move == null && (table.`do` == "choose" || table.`do` == "take" || table.`do` == "thing")
    val kinds = table.`do` == "kind"
    val whom = table.`do` == "whom"
    var whose by remember(table.`do`) { mutableStateOf<Int?>(null) }
    val stall = table.stall.takeIf { table.`do` == "stall" }
    val ask = table.ask.takeIf { table.`do` == "ask" }
    val dare = table.dare.takeIf { table.`do` == "dare" }
    val bargain = table.bargain.takeIf { table.`do` == "bargain" }
    val tale = table.tale.takeIf { table.`do` == "tale" }
    val watching = move == null && !choosing && !kinds && !whom && stall == null && ask == null && dare == null && bargain == null && tale == null
    val say = when {
        leaving -> word("leaveAsk")
        state.screen == "paused" -> word("paused")
        else -> table.say?.let { tell(it.key, it.parts, indonesian) }
    }

    val eye = remember { Eye() }
    var told by remember { mutableStateOf<Told?>(null) }
    LaunchedEffect(table) { eye.sees(table)?.let { told = it } }
    LaunchedEffect(told) {
        if (told == null) return@LaunchedEffect
        delay(TELL_MS)
        told = null
    }

    val back = if (move != null) Cloth else if (watching) Deep else Lit
    BoxWithConstraints(Modifier.fillMaxSize().background(back)) {
        val things = if (table.`do` == "take" || table.`do` == "thing") thingsOf(table, whose) else table.items
        val (wide, high) = maxWidth.value to maxHeight.value
        val l = tableLayout(things.size, wide, high, table.lamps.size, table.aims.size)
        Column(
            Modifier.fillMaxSize()
                .then(if (watching) Modifier.clickable(remember { MutableInteractionSource() }, indication = null) { choose("skip") } else Modifier)
                .padding(l.edge.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(l.gap.dp),
        ) {
            val ink = if (move != null) OnCloth else Cream
            if (stall == null && ask == null && bargain == null && tale == null) table.lamps.withIndex().chunked(2).forEach { two ->
                Row(Modifier.fillMaxWidth().height(TableLayout.LINE.dp), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
                    for ((i, lamps) in two) Lamps(lampsOf(table, i, indonesian), lamps[0], lamps[1], ink)
                    if (two.size == 1) Box(Modifier.weight(1f)) // the third of three
                }
            }
            // Not while the phone is moved about: a palm is all over the screen, and others may see it.
            if (move == null && stall == null && ask == null && bargain == null && tale == null) Seen(table, indonesian, ::word)
            when {
                move != null -> {
                    val touch = byFinger(move, touchOnly, vm.canAim)
                    val ask = touch && !move.touch
                    LaunchedEffect(ask, move.job) { if (ask) choose("touch") }
                    // At the top: the hand is around the lower end.
                    if (move.back) Row(Modifier.fillMaxWidth().height(56.dp)) { Wide(word("putBack"), OnCloth, Cloth) { choose("back") } }
                    val what = if (leaving || state.screen == "paused") say else tell("do_${move.job}${if (touch) "_touch" else ""}", emptyMap(), indonesian) ?: say
                    Moving(move, what, touch, left, vm.strip)
                }
                stall != null -> AtStall(stall, stallLayout(stall.goods.size, stall.own.size, wide, high), say, numbered(indonesian), ::choose)
                ask != null -> HomeOrOn(ask, say, numbered(indonesian), ::choose)
                tale != null -> Told(if (leaving || state.screen == "paused") say ?: "" else word(tale.key), ::word, ::choose)
                dare != null -> Dared(dare, if (leaving || state.screen == "paused") say else null, ::word, ::choose)
                bargain != null -> Offered(bargain, say, ::word, ::choose)
                whom -> Whom(table, say, ::word, { nameOf(table, it, indonesian) }, ::choose)
                kinds -> LiveOrBlank(table.about, say, ::word, ::choose)
                watching -> {
                    outOf(table, indonesian)?.takeIf { !leaving && state.screen != "paused" }?.let { Fitted(it, MaterialTheme.typography.headlineMedium, Cloth, Modifier.fillMaxWidth().height(80.dp)) }
                    Fitted(say ?: word("watch"), MaterialTheme.typography.headlineMedium, Faint, Modifier.weight(1f).fillMaxWidth())
                    waits(table, indonesian)?.let { Fitted(it, MaterialTheme.typography.titleMedium, Cloth, Modifier.fillMaxWidth().height(48.dp)) }
                    table.pot?.let { Fitted("${word("pot")}: ${numbered(indonesian)("number", it)}", MaterialTheme.typography.titleLarge, Cloth, Modifier.fillMaxWidth().height(32.dp)) }
                }
                // A dare and an echo stand in place of "your turn", which the things and the triggers say too.
                else -> Choosing(table, things, l, if (leaving || state.screen == "paused" || table.say?.key != "yourTurn") say else stillGoes(table, indonesian) ?: say, ::word, { targetOf(table, it, indonesian) }, owners(table), things.firstOrNull()?.of, { whose = it }, ::choose)
            }
            if (move == null) Row(Modifier.fillMaxWidth().height(TableLayout.SWITCHES.dp), Arrangement.spacedBy(6.dp)) {
                Small(word("touchOnly"), touchOnly, Modifier.weight(1f)) { vm.setTouchOnly(!touchOnly) }
                Small("ID", indonesian, Modifier.width(56.dp)) { vm.setIndonesian(true) }
                Small("EN", !indonesian, Modifier.width(56.dp)) { vm.setIndonesian(false) }
            }
        }
        told?.let { Telling(it, ::word) { told = null } }
    }
}

@Composable
private fun RowScope.Lamps(name: String, lit: Int, of: Int, ink: Color) {
    Row(Modifier.weight(1f), Arrangement.spacedBy(5.dp), Alignment.CenterVertically) {
        Fitted(name, MaterialTheme.typography.titleMedium, ink, Modifier.weight(1f, fill = false).height(TableLayout.LINE.dp), Alignment.CenterStart, most = 17.dp)
        for (i in 0 until of) Canvas(Modifier.size(12.dp, 17.dp)) {
            val r = CornerRadius(size.width / 2, size.height * 0.45f)
            if (i < lit) drawRoundRect(if (ink == Cream) Flame else AtOther, cornerRadius = r)
            else drawRoundRect(ink.copy(alpha = 0.5f), Offset(1.5.dp.toPx(), 1.5.dp.toPx()), Size(size.width - 3.dp.toPx(), size.height - 3.dp.toPx()), r, Stroke(2.dp.toPx()))
        }
    }
}

/** What waits for oneself: a trap under one's cloth, and a doll. Null: nothing. */
internal fun waits(table: Table, indonesian: Boolean): String? = listOfNotNull(
    table.lies?.trap?.let { tell("underCloth", mapOf("i" to JsonPrimitive(it)), indonesian) },
    if (table.lies?.doll == true) tell("dollThere", emptyMap(), indonesian) else null,
).joinToString(" ").ifEmpty { null }

/** The shells one has seen, each in its place from the chamber on, what waits for one, and how many things one has. */
@Composable
private fun Seen(table: Table, indonesian: Boolean, word: (String) -> String) {
    Row(Modifier.fillMaxWidth().height(TableLayout.LINE.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
        // Chili in the eyes: nothing is known any more.
        if (table.blind) Fitted("? ? ?", MaterialTheme.typography.titleLarge, Warn, Modifier.width(72.dp).fillMaxHeight(), Alignment.CenterStart)
        else for (kind in shellRow(table.known)) Shell(kind, kind?.let { word("k_$it") }, Modifier.size(18.dp, TableLayout.LINE.dp), kind?.let { word("k_${shellLook(it).countsAs}").take(1) })
        // The laptop does not say it, for somebody who must not know.
        val told = table.told
        if (told != null && told.size == 2 && !table.blind) Fitted(tell("loaded", mapOf("l" to JsonPrimitive(told[0]), "b" to JsonPrimitive(told[1])), indonesian) ?: "", MaterialTheme.typography.titleMedium, Cream, Modifier.weight(1f).fillMaxHeight())
        else Box(Modifier.weight(1f))
        table.lies?.trap?.let { Waiting(it, tell("underCloth", mapOf("i" to JsonPrimitive(it)), indonesian) ?: it, Wine) }
        if (table.lies?.doll == true) Waiting("doll", word("dollThere"), Raised)
        table.clock?.let { Fitted("$it", MaterialTheme.typography.titleLarge, if (it <= LATE) OnCloth else Warn, Modifier.width(48.dp).fillMaxHeight().clip(RoundedCornerShape(8.dp)).background(if (it <= LATE) Warn else Deep)) }
        table.full?.let { (n, of) -> Fitted("$n/$of", MaterialTheme.typography.titleMedium, if (n >= of) Warn else Faint, Modifier.width(72.dp).fillMaxHeight(), Alignment.CenterEnd) }
    }
}

/** Something of one's own that lies beside the gun: its picture on cloth. */
@Composable
private fun Waiting(kind: String, says: String, back: Color) {
    val icon = remember(kind) { PathParser().parsePathString(ICONS[kind] ?: UNKNOWN).toPath() }
    Canvas(Modifier.size(TableLayout.LINE.dp).clip(RoundedCornerShape(6.dp)).background(back).semantics { contentDescription = says }.padding(3.dp)) {
        scale(size.width / 24f, size.width / 24f, Offset.Zero) { drawPath(icon, Cloth, style = Stroke(2.2f, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
    }
}

/** What to write on the gun, or which shell to add: live or blank. */
@Composable
private fun ColumnScope.LiveOrBlank(about: String?, say: String?, word: (String) -> String, choose: (String) -> Unit) {
    about?.let { Fitted(word(it), MaterialTheme.typography.headlineMedium, Cloth, Modifier.fillMaxWidth().height(40.dp)) }
    Fitted(say ?: word("which"), MaterialTheme.typography.headlineSmall, Cream, Modifier.fillMaxWidth().height(44.dp))
    for (kind in listOf("live", "blank")) Row(
        Modifier.weight(1f).fillMaxWidth().clip(Round).background(shellColor(kind)).clickable { choose(kind) }.padding(16.dp), Arrangement.spacedBy(16.dp), Alignment.CenterVertically,
    ) {
        Shell(kind, null, Modifier.fillMaxHeight().aspectRatio(0.55f).clip(RoundedCornerShape(8.dp)).background(Deep).padding(6.dp))
        Fitted(word("c_$kind"), MaterialTheme.typography.displayMedium, Color.White, Modifier.weight(1f).fillMaxHeight())
    }
    Row(Modifier.fillMaxWidth().height(60.dp)) { Wide(word("putBack"), Raised, Cream) { choose("back") } }
}

internal fun shellColor(kind: String): Color = shellLook(kind).body

/** Red for a live one, blue for a blank, and the others by their rings and tops too; with the [letter] of what it counts as, for those who see no difference; only its outline when it is not known. */
@Composable
internal fun Shell(kind: String?, name: String?, modifier: Modifier, letter: String? = null) {
    Box(modifier.semantics { name?.let { contentDescription = it } }, Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            val foot = size.height * 0.2f
            val r = CornerRadius(size.width * 0.22f)
            if (kind == null) {
                val w = 1.5.dp.toPx()
                drawRoundRect(Faint.copy(alpha = 0.6f), Offset(w / 2, w / 2), Size(size.width - w, size.height - w), r, Stroke(w))
                return@Canvas
            }
            val look = shellLook(kind)
            drawRoundRect(look.body, size = Size(size.width, size.height - foot / 2), cornerRadius = if (look.round) CornerRadius(size.width / 2) else r)
            if (look.round) drawRect(look.body, Offset(0f, size.height * 0.5f), Size(size.width, size.height * 0.4f))
            for (at in look.rings) drawRect(look.ring, Offset(0f, size.height * at), Size(size.width, size.height * 0.055f))
            drawRoundRect(Flame, Offset(0f, size.height - foot), Size(size.width, foot), CornerRadius(size.width * 0.08f))
        }
        letter?.let { Fitted(it, MaterialTheme.typography.labelLarge, kind?.let { k -> shellLook(k).ink } ?: Color.White, Modifier.matchParentSize().padding(bottom = 5.dp)) }
    }
}

/** One's things, and the gun; or what the glove may take; or which of one's own goes into the bag. And once one of them is picked, what it does. */
@Composable
private fun Choosing(table: Table, things: List<Item>, l: TableLayout, say: String?, word: (String) -> String, target: (Int) -> String, owners: List<Pair<Int, String>>, whose: Int?, look: (Int) -> Unit, choose: (String) -> Unit) {
    val burn = table.`do` == "thing"
    val take = table.`do` == "take" || burn // it is not one's own turn at the gun: one of these, or back
    var picked by remember(table.`do`) { mutableStateOf<Int?>(null) }
    val open = things.find { it.id == picked }
    // Of several others: under whose name one looks.
    if (take && owners.isNotEmpty()) Row(Modifier.fillMaxWidth().height(l.say.dp), Arrangement.spacedBy(l.gap.dp)) {
        for ((i, name) in owners) Wide(name, if (i == whose) Cloth else Raised, if (i == whose) OnCloth else Cream) {
            picked = null
            look(i)
        }
    } else Fitted(say ?: "", MaterialTheme.typography.titleLarge, Cloth, Modifier.fillMaxWidth().height(l.say.dp))
    for (row in things.chunked(l.inARow)) Row(Modifier.fillMaxWidth().height(l.thingHigh.dp), Arrangement.spacedBy(l.gap.dp)) {
        for (item in row) Thing(item, word(item.kind), l.named, item.id == picked, Modifier.width(l.thingWide.dp).fillMaxHeight()) {
            picked = item.id
            if (!take) choose("item:${item.id}")
        }
    }
    if (open != null) {
        Column(Modifier.fillMaxWidth().height(l.foot.dp), Arrangement.spacedBy(l.gap.dp)) {
            Row(Modifier.fillMaxWidth().height(32.dp), Arrangement.spacedBy(8.dp)) {
                Fitted(word(open.kind), MaterialTheme.typography.headlineMedium, Cloth, Modifier.weight(1f).fillMaxHeight())
                if (take) table.left?.let { Fitted("$it", MaterialTheme.typography.headlineMedium, Warn, Modifier.width(48.dp).fillMaxHeight()) } // it still runs
            }
            val costs = !take && open.no == null && breaks(table.dare, "use")
            val apart = costsApart(l.foot, l.gap)
            Fitted(word(open.no ?: "${open.kind}_") + if (costs && !apart) " " + word("dareCosts") else "", MaterialTheme.typography.headlineSmall, if (costs && !apart) Warn else Cream, Modifier.fillMaxWidth().weight(1f))
            if (costs && apart) Costs(word("dareCosts"), COSTS.toInt())
            Row(Modifier.fillMaxWidth().height(60.dp), Arrangement.spacedBy(l.gap.dp)) {
                Wide(word("cancel"), Raised, Cream) {
                    picked = null
                    if (!take) choose("back")
                }
                if (open.no == null) Wide(word(if (burn) "burn" else "use"), if (burn) AtOther else Cloth, if (burn) Color.White else OnCloth) { choose(if (burn) "gives:${open.id}" else if (take) "take:${open.id}" else "use") }
            }
        }
        return
    }
    if (take) {
        Column(Modifier.fillMaxWidth().height(l.foot.dp), Arrangement.spacedBy(l.gap.dp)) {
            if (owners.isNotEmpty()) Fitted(say ?: "", MaterialTheme.typography.titleLarge, Cream, Modifier.fillMaxWidth().height(28.dp))
            Fitted("${table.left ?: ""}", MaterialTheme.typography.displayLarge, Cloth, Modifier.fillMaxWidth().weight(1f))
            Row(Modifier.fillMaxWidth().height(60.dp)) { Wide(word("putBack"), Raised, Cream) { choose("back") } }
        }
        return
    }
    val self = table.aims.lastOrNull()
    val one = @Composable { slot: Int, wide: Float ->
        Trigger(
            target(slot), if (slot == self) "${word("hold")}\n${word("goOn")}" else if (breaks(table.dare, "other")) "${word("hold")}\n${word("dareCosts")}" else word("hold"),
            if (slot == self) AtSelf else AtOther, slot, Modifier.size(wide.dp, l.triggerHigh.dp),
        ) { choose("at:$slot") }
    }
    Column(Modifier.fillMaxWidth().height(l.foot.dp), Arrangement.spacedBy(l.gap.dp)) {
        for (row in table.aims.chunked(l.triggersInARow)) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(l.gap.dp)) {
            // Of three the last one, oneself, has a row of its own.
            for (slot in row) one(slot, if (row.size < l.triggersInARow) 2 * l.triggerWide + l.gap else l.triggerWide)
        }
    }
}

/** Whom something is for: one button for each. */
@Composable
private fun ColumnScope.Whom(table: Table, say: String?, word: (String) -> String, name: (Int) -> String, choose: (String) -> Unit) {
    table.about?.let { Fitted(word(it), MaterialTheme.typography.headlineMedium, Cloth, Modifier.fillMaxWidth().height(40.dp)) }
    Fitted(say ?: word("whom"), MaterialTheme.typography.headlineSmall, Cream, Modifier.fillMaxWidth().height(44.dp))
    for (slot in table.aims) Fitted(
        name(slot), MaterialTheme.typography.displayMedium, Color.White,
        Modifier.weight(1f).fillMaxWidth().clip(Round).background(AtOther).clickable { choose("at:$slot") }.padding(16.dp),
    )
    Row(Modifier.fillMaxWidth().height(60.dp)) { Wide(word("putBack"), Raised, Cream) { choose("back") } }
}

/** What something costs, in red. */
@Composable
internal fun Costs(text: String, high: Int) = Fitted(text, MaterialTheme.typography.titleMedium, Color.White, Modifier.fillMaxWidth().height(high.dp).clip(RoundedCornerShape(12.dp)).background(Wine).padding(horizontal = 10.dp, vertical = 3.dp))

@Composable
private fun Thing(item: Item, name: String, named: Boolean, open: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val touch = remember { MutableInteractionSource() }
    val pressed by touch.collectIsPressedAsState()
    val icon = remember(item.kind) { PathParser().parsePathString(ICONS[item.kind] ?: UNKNOWN).toPath() }
    val up = pressed || open
    val faded = item.no != null
    Column(
        modifier.graphicsLayer { // it comes up to the finger
            translationY = if (up) -6.dp.toPx() else 0f
            rotationZ = if (up) -3f else 0f
            scaleX = if (up) 1.06f else 1f
            scaleY = scaleX
        }.clip(if (named) Round else RoundedCornerShape(12.dp)).background(if (open) Cloth else Raised)
            .clickable(touch, indication = null, onClick = onClick).semantics { contentDescription = name }.padding(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        val ink = (if (open) OnCloth else Cloth).copy(alpha = if (faded) 0.45f else 1f)
        Canvas(Modifier.size(if (named) 36.dp else 38.dp)) {
            scale(size.width / 24f, size.width / 24f, Offset.Zero) { drawPath(icon, ink, style = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
        }
        if (named) Fitted(name, MaterialTheme.typography.labelLarge, if (open) OnCloth else Cream.copy(alpha = if (faded) 0.5f else 1f), Modifier.weight(1f).fillMaxWidth(), most = 13.dp)
    }
}

@Composable
private fun RowScope.Wide(text: String, back: Color, ink: Color, onClick: () -> Unit) {
    Fitted(text, MaterialTheme.typography.titleLarge, ink, Modifier.weight(1f).fillMaxHeight().clip(Round).background(back).clickable(onClick = onClick).padding(horizontal = 10.dp))
}

@Composable
private fun Small(text: String, on: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Fitted(text, MaterialTheme.typography.labelLarge, if (on) OnCloth else Cream, modifier.fillMaxHeight().clip(RoundedCornerShape(12.dp)).background(if (on) Cloth else Color(0x66000000)).clickable(onClick = onClick).padding(horizontal = 8.dp))
}
