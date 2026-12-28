package dev.phonetennis.controller.ui

import androidx.compose.ui.graphics.Color
import dev.phonetennis.controller.protocol.Dare
import dev.phonetennis.controller.protocol.Item
import dev.phonetennis.controller.protocol.Known
import dev.phonetennis.controller.protocol.Move
import dev.phonetennis.controller.protocol.Table

/** How large everything is while somebody chooses, in dp, from the top: lamps, shells seen, what to do, the things, the triggers, the switches. Nothing scrolls, so that no scrolling ends on a trigger. */
class TableLayout(
    val edge: Float, val gap: Float, val say: Float,
    val inARow: Int, val rows: Int, val named: Boolean, val thingWide: Float, val thingHigh: Float,
    /** For both triggers, or for what a picked thing does. */
    val foot: Float,
    /** So many triggers lie beside each other: two where there is no room for all of them above each other. */
    val triggersInARow: Int, val triggerWide: Float, val triggerHigh: Float,
    /** Two for lamps of three or four players, and one for the shells seen; else one for each. */
    private val lines: Int,
) {
    private val things: Float get() = if (rows == 0) 0f else rows * thingHigh + (rows - 1) * gap
    val high: Float get() = 2 * edge + LINE * lines + say + things + foot + SWITCHES + gap * (lines + if (rows == 0) 2 else 3)

    companion object {
        const val LINE = 26f
        const val SWITCHES = 48f
    }
}

/** With so many things they have names, and from there on only pictures. */
private const val NAMED = 8
private const val LEAST_THING = 48f
private const val LEAST_TRIGGER = 96f
/** The things leave so much for the triggers if they can. */
private const val FOOT = 2 * 104f

/** [players]: at the table; [aims]: how many triggers there are. */
fun tableLayout(count: Int, wide: Float, high: Float, players: Int = 2, aims: Int = 2): TableLayout {
    val small = high < 700
    val edge = if (small) 12f else 20f
    val gap = if (small) 6f else 10f
    val lines = if (players > 2) 3 else 2
    val say = if (!small) 64f else if (players > 2) 48f else 44f // large enough for a finger: names stand there too
    val named = count <= NAMED
    val inARow = if (named) 4 else 5
    val rows = (count + inARow - 1) / inARow
    val inside = wide - 2 * edge
    val free = high - 2 * edge - lines * TableLayout.LINE - say - TableLayout.SWITCHES - gap * (lines + if (rows == 0) 2 else 3)
    val thing = if (rows == 0) 0f else ((free - FOOT - (rows - 1) * gap) / rows).coerceIn(LEAST_THING, if (named) 92f else 68f)
    val foot = free - rows * thing - maxOf(0, rows - 1) * gap
    val above = maxOf(2, aims)
    val inRow = if ((foot - (above - 1) * gap) / above < LEAST_TRIGGER) 2 else 1
    val rowsOf = (above + inRow - 1) / inRow
    return TableLayout(
        edge, gap, say, inARow, rows, named, (inside - (inARow - 1) * gap) / inARow, thing, foot,
        inRow, (inside - (inRow - 1) * gap) / inRow, (foot - (rowsOf - 1) * gap) / rowsOf, lines,
    )
}

/** Where a picked thing is told of: its name, and its two buttons. */
private const val NAME = 32f
private const val BUTTONS = 60f
const val COSTS = 48f
/** What it costs has a line of its own; where there is no room for that it follows what the thing does, in the same text. */
fun costsApart(foot: Float, gap: Float): Boolean = foot - openHigh(gap, true) >= 56f
/** All but the text. */
fun openHigh(gap: Float, costs: Boolean): Float = NAME + BUTTONS + 2 * gap + if (costs) COSTS + gap else 0f

/** What is called when a night was won, and what going on is. */
fun nextWords(next: String?): Pair<String, String> = when (next) {
    "dawn" -> "winNight" to "goDawn"
    "seat" -> "winDawn" to "takeSeat"
    else -> "winNight" to "goOnNight"
}

/** The stall, in dp, from the top: points, what the seller says, what is for sale, one's own charms, what the picked one does with its button, other things and back to the table, the switches. */
class StallLayout(
    val edge: Float, val gap: Float, val say: Float, val inARow: Int, val rows: Int, val goodWide: Float, val goodHigh: Float, val ownWide: Float, val ownHigh: Float, val foot: Float,
    /** Between the button that buys and the one that leaves. */
    val apart: Float,
) {
    val high: Float get() = 2 * edge + POINTS + say + rows * goodHigh + (rows - 1) * gap + (if (ownHigh > 0) LABEL + ownHigh + 2 * gap else 0f) + foot + apart + BUTTON + TableLayout.SWITCHES + gap * 4

    companion object {
        const val POINTS = 40f
        const val BUTTON = 52f
        /** The line above one's own charms. */
        const val LABEL = 18f
    }
}

/** Up to five wares lie in one row, more of them in two: then each is wide and low, its price beside its picture. */
fun stallLayout(goods: Int, own: Int, wide: Float, high: Float): StallLayout {
    val small = high < 700
    val edge = if (small) 12f else 20f
    val gap = if (small) 6f else 10f
    val say = if (small) 40f else 64f
    val rows = if (goods > 5) 2 else 1
    val inARow = if (rows == 2) (goods + 1) / 2 else 5
    val good = if (rows == 2) (if (small) 50f else 68f) else if (small) 78f else 104f
    val charm = if (own == 0) 0f else if (small) 50f else 72f
    val apart = 2 * gap + 2 // the gaps of the column, and a little more
    fun each(n: Int): Float = (wide - 2 * edge - (n - 1) * gap) / n
    fun with(foot: Float) = StallLayout(edge, gap, say, inARow, rows, each(inARow), good, each(5), charm, foot, apart)
    return with(high - with(0f).high)
}

/** The movement is made on the screen, and not with the phone. */
fun byFinger(move: Move, touchOnly: Boolean, canAim: Boolean): Boolean = move.touch || touchOnly || !canAim || move.job !in JOBS

/** These go to the side; all else goes up and down. */
fun liesAcross(job: String): Boolean = job in ACROSS
private val ACROSS = setOf("matches", "driver", "bag", "carbon", "chalk", "bell")

/** The kinds of the shells from the chamber to the last one seen; null: not seen. */
fun shellRow(known: List<Known>): List<String?> = (1..(known.maxOfOrNull { it.place } ?: 0)).map { at -> known.find { it.place == at }?.kind }

/** Shells that are the player's own. */
val SHELLS = setOf("salt", "honey", "echo")

/** How a shell is drawn: [rings] of this colour at so much of its height, and whether its top is round. [countsAs]: live or blank. */
data class ShellLook(val countsAs: String, val body: Color, val ink: Color, val rings: List<Float> = emptyList(), val ring: Color = Color.Unspecified, val round: Boolean = false)

private val Red = Color(0xFFC9382B)
private val Blue = Color(0xFF2F5FC4)
private val Dark = Color(0xFF2A1238)
private val BLANK = ShellLook("blank", Blue, Color.White)
private val LOOKS = mapOf(
    "live" to ShellLook("live", Red, Color.White, listOf(0.14f), Color(0xFFFFE08A)),
    "blank" to BLANK,
    "gold" to ShellLook("live", Color(0xFFFFC83A), Dark, listOf(0.1f, 0.66f), Red),
    "salt" to ShellLook("live", Color(0xFFF4F2FF), Dark, listOf(0.06f, 0.7f), Blue),
    "honey" to ShellLook("blank", Color(0xFFFFAB1A), Dark, round = true),
    "echo" to ShellLook("blank", Color(0xFF8A3FE8), Color.White, listOf(0.04f, 0.13f, 0.68f), Color.White),
)
/** One that this app does not know yet looks like a blank. */
fun shellLook(kind: String): ShellLook = LOOKS[kind] ?: BLANK

/** Whether that would be backing out of the dare. [act]: other or self, a shot at them, or use. */
fun breaks(dare: Dare?, act: String): Boolean = dare?.taken == true && when (dare.which) {
    "self" -> act == "other"
    "bare" -> act == "use"
    else -> false
}

/** Whose lamps those are: one's own first. */
fun lampsOf(table: Table, i: Int, indonesian: Boolean): String = if (i == 0) tell("you", emptyMap(), indonesian)!! else table.names.getOrNull(i - 1) ?: tell("dalang", emptyMap(), indonesian)!!
/** Who is shot at in that slot: oneself last. */
fun targetOf(table: Table, slot: Int, indonesian: Boolean): String = if (slot == table.aims.lastOrNull()) tell("atMe", emptyMap(), indonesian)!! else nameOf(table, slot, indonesian)

/** What whoever plays that slot is called. */
fun nameOf(table: Table, slot: Int, indonesian: Boolean): String = table.names.getOrNull((table.who.ifEmpty { table.aims }).indexOf(slot)) ?: tell("atHim", emptyMap(), indonesian)!!

/** With several others: those who have something that may be taken, by their place among the names, and what they are called. */
fun owners(table: Table): List<Pair<Int, String>> = table.others.mapNotNull { it.of }.distinct().sorted().map { it to (table.names.getOrNull(it) ?: "") }
/** What may be taken from [whose], or from the first of them who has anything. */
fun thingsOf(table: Table, whose: Int?): List<Item> {
    val all = owners(table).map { it.first }
    val of = whose.takeIf { it in all } ?: all.firstOrNull() ?: return table.others
    return table.others.filter { it.of == of }
}

/** That one is out until the next round, or that this one is between the others. Null: one is in it. */
fun outOf(table: Table, indonesian: Boolean): String? = if (!table.out) null else tell(if (table.lamps.firstOrNull()?.getOrNull(1) == 0) "youWatch" else "youOut", emptyMap(), indonesian)

/** What still goes in this turn: a dare that was taken, and an echo. Null: nothing. */
fun stillGoes(table: Table, indonesian: Boolean): String? = listOfNotNull(
    table.dare?.takeIf { it.taken }?.let { tell("dareNow_${it.which}", emptyMap(), indonesian) },
    if (table.echo) tell("echoOn", emptyMap(), indonesian) else null,
).joinToString(" ").ifEmpty { null }

/** What was just learnt, and by what. */
data class Told(val job: String, val shell: Known)

/** Notices which shell a card, a magnifier or a die told of, or a copy of one by carbon, to show it large, once. */
class Eye {
    private var job: String? = null
    /** What is in the hand and has not told anything yet. */
    private var asked: String? = null
    private var before = emptyList<Known>()

    fun sees(table: Table): Told? {
        val now = table.move?.job
        if (now != null && now != job) {
            asked = now.takeIf { it in TELL }
            before = table.known
        }
        job = now
        val by = asked ?: return null
        val new = table.known.filter { it !in before }
        if (by == "carbon" && new.size > 1) { // that was oil: the row says it
            asked = null
            return null
        }
        val shell = new.firstOrNull()
        if (shell != null || table.`do` == "choose") asked = null // told, or put back
        return shell?.let { Told(by, it) }
    }

    private companion object {
        val TELL = setOf("card", "magnifier", "dice", "carbon")
    }
}
