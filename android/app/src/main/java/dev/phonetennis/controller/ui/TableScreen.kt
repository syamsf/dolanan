package dev.phonetennis.controller.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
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
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.input.pointer.isOutOfBounds
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.AppViewModel
import dev.phonetennis.controller.protocol.Item
import dev.phonetennis.controller.protocol.Move
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.Table
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.session.StripSender
import dev.phonetennis.controller.session.TablePress

private val Deep = Color(0xFF1D1648)
private val Lit = Color(0xFF33245F)
private val Raised = Color(0xFF4A3A86)
private val Cloth = Color(0xFFFFCF7A)
private val OnCloth = Color(0xFF2A1238)
private val Cream = Color(0xFFFBF3E4)
private val Faint = Color(0xFFC3B8E4)
private val Flame = Color(0xFFFFB340)
private val AtOther = Color(0xFFC9382B)
private val AtSelf = Color(0xFF2F5FC4)
private val Round = RoundedCornerShape(18.dp)
private const val IN_A_ROW = 4

/** Drawn on a square of 24, and what stands for a thing this app does not know yet. */
private val ICONS = mapOf("saw" to "M3 9h13l5 3v4h-5l-13-2zM5 14v2M8 14.5v2M11 15v2")
private const val UNKNOWN = "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"
/** The movements it has a picture of. */
private val JOBS = setOf("saw", "pump")

/** For a game at a table: in your turn your things and the trigger, then the movement to make, and else nothing to do. */
@Composable
fun TableScreen(vm: AppViewModel, state: ToPhone.State, table: Table) {
    val indonesian by vm.indonesian.collectAsState()
    val touchOnly by vm.touchOnly.collectAsState()
    val left by vm.leftHanded.collectAsState()
    val leaving = backTwice(vm::leave)
    fun word(key: String): String = tell(key, emptyMap(), indonesian) ?: key
    fun choose(what: String) = vm.session.send(PhoneMsg.Choose(what))
    val paused = state.screen == "paused"
    val move = table.move.takeIf { table.`do` == "move" }
    val watching = move == null && table.`do` != "choose"

    Column(
        Modifier.fillMaxSize().background(if (move != null) Cloth else if (watching) Deep else Lit)
            .then(if (watching) Modifier.clickable(remember { MutableInteractionSource() }, indication = null) { choose("skip") } else Modifier)
            .padding(horizontal = 20.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        val ink = if (move != null) OnCloth else Cream
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            table.lamps.forEachIndexed { i, (lit, of) -> Lamps(word(if (i == 0) "you" else "dalang"), lit, of, ink) }
        }
        val say = if (paused) word("paused") else table.say?.let { tell(it.key, it.parts, indonesian) }
        when {
            move != null -> {
                val touch = move.touch || touchOnly || !vm.canAim || move.job !in JOBS
                LaunchedEffect(touch) { if (touch && !move.touch) choose("touch") }
                if (move.back) Wide(word("putBack"), OnCloth, Cloth) { choose("back") } // at the top: the hand is around the lower end
                Moving(move, if (paused) say else tell("do_${move.job}${if (touch) "_touch" else ""}", emptyMap(), indonesian) ?: say, touch, left, vm.strip)
            }
            watching -> Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
                Text(say ?: word("watch"), style = MaterialTheme.typography.headlineMedium, color = Faint, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
            }
            else -> Choosing(table, say, ::word, ::choose)
        }
        if (leaving) Text(word("leave"), style = MaterialTheme.typography.titleMedium, color = if (move != null) OnCloth else Warn)
        // Not while the phone is moved about: a palm is all over the screen.
        if (move == null) Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
            Small(word("touchOnly"), touchOnly) { vm.setTouchOnly(!touchOnly) }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Small("ID", indonesian) { vm.setIndonesian(true) }
                Small("EN", !indonesian) { vm.setIndonesian(false) }
            }
        }
    }
}

@Composable
private fun Lamps(name: String, lit: Int, of: Int, ink: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(name, color = ink, fontWeight = FontWeight.Black, style = MaterialTheme.typography.titleMedium)
        for (i in 0 until of) Canvas(Modifier.size(12.dp, 17.dp)) {
            val r = CornerRadius(size.width / 2, size.height * 0.45f)
            if (i < lit) drawRoundRect(if (ink == Cream) Flame else AtOther, cornerRadius = r)
            else drawRoundRect(ink.copy(alpha = 0.5f), Offset(1.5.dp.toPx(), 1.5.dp.toPx()), Size(size.width - 3.dp.toPx(), size.height - 3.dp.toPx()), r, Stroke(2.dp.toPx()))
        }
    }
}

/** One's things, and the gun; or, once one of them is picked, what it does. */
@Composable
private fun ColumnScope.Choosing(table: Table, say: String?, word: (String) -> String, choose: (String) -> Unit) {
    var picked by remember { mutableStateOf<Int?>(null) }
    val open = table.items.find { it.id == picked }
    say?.let { Text(it, style = MaterialTheme.typography.titleLarge, color = Cloth, fontWeight = FontWeight.Black, textAlign = TextAlign.Center) }
    for (row in table.items.chunked(IN_A_ROW)) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
        for (item in row) Thing(item, word(item.kind), item.id == picked, Modifier.weight(1f)) {
            picked = item.id
            choose("item:${item.id}")
        }
        repeat(IN_A_ROW - row.size) { Box(Modifier.weight(1f)) }
    }
    Box(Modifier.weight(1f))
    if (open != null) {
        Text(word(open.kind), style = MaterialTheme.typography.headlineSmall, color = Cloth, fontWeight = FontWeight.Black)
        Text(word(open.no ?: "${open.kind}_"), style = MaterialTheme.typography.titleMedium, color = Cream, textAlign = TextAlign.Center)
        if (open.no == null) Wide(word("use"), Cloth, OnCloth) { choose("use") }
        Wide(word("cancel"), Raised, Cream) {
            picked = null
            choose("back")
        }
        return
    }
    val self = table.aims.lastOrNull()
    for (slot in table.aims) Trigger(
        word(if (slot == self) "atMe" else "atHim"), if (slot == self) "${word("hold")}\n${word("goOn")}" else word("hold"),
        if (slot == self) AtSelf else AtOther, slot, Modifier.weight(1.6f),
    ) { choose("at:$slot") }
}

@Composable
private fun Thing(item: Item, name: String, open: Boolean, modifier: Modifier, onClick: () -> Unit) {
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
        }.clip(Round).background(if (open) Cloth else Raised).clickable(touch, indication = null, onClick = onClick).padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        val ink = (if (open) OnCloth else Cloth).copy(alpha = if (faded) 0.45f else 1f)
        Canvas(Modifier.size(38.dp)) {
            scale(size.width / 24f, size.width / 24f, Offset.Zero) { drawPath(icon, ink, style = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
        }
        Text(name, color = if (open) OnCloth else Cream.copy(alpha = if (faded) 0.5f else 1f), fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge, maxLines = 1)
    }
}

/** Shoots after a finger was on it for a while; a ring round it says how long it still takes. */
@Composable
private fun Trigger(title: String, says: String, color: Color, slot: Int, modifier: Modifier, onFire: () -> Unit) {
    val fire by rememberUpdatedState(onFire)
    val press = remember(slot) { TablePress { fire() } }
    var down by remember(slot) { mutableStateOf(false) }
    var k by remember(slot) { mutableFloatStateOf(0f) }
    LaunchedEffect(press, down) {
        k = 0f
        while (down) withFrameNanos { k = press.tick(it / 1_000_000) }
    }
    Box(
        modifier.fillMaxWidth().clip(Round).background(color).pointerInput(press) {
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
            val path = androidx.compose.ui.graphics.Path().apply {
                addRoundRect(androidx.compose.ui.geometry.RoundRect(androidx.compose.ui.geometry.Rect(Offset(w / 2, w / 2), box), CornerRadius(14.dp.toPx())))
            }
            val all = androidx.compose.ui.graphics.PathMeasure().apply { setPath(path, true) }
            val part = androidx.compose.ui.graphics.Path()
            if (k > 0f && all.getSegment(0f, all.length * k, part, true)) drawPath(part, Cloth, style = Stroke(w, cap = StrokeCap.Round))
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(title, style = MaterialTheme.typography.headlineSmall, color = Color.White, fontWeight = FontWeight.Black)
            Text(says, style = MaterialTheme.typography.titleMedium, color = Color.White, textAlign = TextAlign.Center)
        }
    }
}

/** The movement as a picture, or as a strip for a finger, and how far it is. */
@Composable
private fun ColumnScope.Moving(move: Move, says: String?, touch: Boolean, left: Boolean, strip: StripSender) {
    says?.let { Text(it, style = MaterialTheme.typography.headlineMedium, color = OnCloth, fontWeight = FontWeight.Black, textAlign = TextAlign.Center) }
    Canvas(Modifier.fillMaxWidth().heightIn(min = 16.dp, max = 16.dp)) {
        val r = CornerRadius(size.height / 2)
        drawRoundRect(OnCloth.copy(alpha = 0.25f), cornerRadius = r)
        drawRoundRect(AtOther, size = Size(size.width * move.k.toFloat().coerceIn(0f, 1f), size.height), cornerRadius = r)
    }
    if (move.job in JOBS) Box(Modifier.weight(1f).fillMaxWidth().clip(Round).background(OnCloth).padding(12.dp), Alignment.Center) { GuidePicture(move.job, left) }
    if (touch) Strip(strip, Modifier.weight(1.4f))
}

/** A finger here does what the phone should: up is forward, down is back. */
@Composable
private fun Strip(strip: StripSender, modifier: Modifier) {
    /** From 0, the top, to 1. */
    var at by remember { mutableFloatStateOf(0.5f) }
    LaunchedEffect(strip) { while (true) withFrameNanos { strip.tick(android.os.SystemClock.elapsedRealtimeNanos() / 1e6) } }
    Canvas(
        modifier.fillMaxWidth().clip(Round).background(OnCloth.copy(alpha = 0.18f)).pointerInput(strip) {
            val edge = 40.dp.toPx() // as far as the knob gets
            awaitEachGesture {
                var c = awaitFirstDown()
                while (c.pressed) {
                    at = ((c.position.y - edge) / (size.height - 2 * edge)).coerceIn(0f, 1f)
                    strip.move(1.0 - 2.0 * at)
                    c.consume()
                    c = awaitPointerEvent().changes.find { it.id == c.id } ?: break
                }
            }
        },
    ) {
        val edge = 40.dp.toPx()
        val x = size.width / 2
        drawLine(OnCloth.copy(alpha = 0.35f), Offset(x, edge), Offset(x, size.height - edge), 10.dp.toPx(), StrokeCap.Round)
        drawCircle(OnCloth, 34.dp.toPx(), Offset(x, edge + (size.height - 2 * edge) * at))
        drawCircle(Cloth, 8.dp.toPx(), Offset(x, edge + (size.height - 2 * edge) * at))
    }
}

@Composable
private fun Wide(text: String, back: Color, ink: Color, onClick: () -> Unit) {
    Box(Modifier.fillMaxWidth().clip(Round).background(back).clickable(onClick = onClick).padding(vertical = 16.dp), Alignment.Center) {
        Text(text, style = MaterialTheme.typography.titleLarge, color = ink, fontWeight = FontWeight.Black)
    }
}

@Composable
private fun Small(text: String, on: Boolean, onClick: () -> Unit) {
    Box(Modifier.clip(RoundedCornerShape(12.dp)).background(if (on) Cloth else Color(0x66000000)).clickable(onClick = onClick).heightIn(min = 44.dp).padding(horizontal = 14.dp), Alignment.Center) {
        Text(text, style = MaterialTheme.typography.labelLarge, color = if (on) OnCloth else Cream, fontWeight = FontWeight.Bold)
    }
}
