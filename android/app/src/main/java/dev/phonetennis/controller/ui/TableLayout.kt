package dev.phonetennis.controller.ui

import dev.phonetennis.controller.protocol.Known
import dev.phonetennis.controller.protocol.Move
import dev.phonetennis.controller.protocol.Table

/** How large everything is while somebody chooses, in dp, from the top: lamps, shells seen, what to do, the things, the triggers, the switches. Nothing scrolls, so that no scrolling ends on a trigger. */
class TableLayout(
    val edge: Float, val gap: Float, val say: Float,
    val inARow: Int, val rows: Int, val named: Boolean, val thingWide: Float, val thingHigh: Float,
    /** For both triggers, or for what a picked thing does. */
    val foot: Float,
    /** The triggers lie beside each other, not above each other. */
    val aside: Boolean, val triggerWide: Float, val triggerHigh: Float,
) {
    private val things: Float get() = if (rows == 0) 0f else rows * thingHigh + (rows - 1) * gap
    val high: Float get() = 2 * edge + LINE * 2 + say + things + foot + SWITCHES + gap * (if (rows == 0) 4 else 5)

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

fun tableLayout(count: Int, wide: Float, high: Float): TableLayout {
    val small = high < 700
    val edge = if (small) 12f else 20f
    val gap = if (small) 6f else 10f
    val say = if (small) 44f else 64f
    val named = count <= NAMED
    val inARow = if (named) 4 else 5
    val rows = (count + inARow - 1) / inARow
    val inside = wide - 2 * edge
    val free = high - 2 * edge - 2 * TableLayout.LINE - say - TableLayout.SWITCHES - gap * (if (rows == 0) 4 else 5)
    val thing = if (rows == 0) 0f else ((free - FOOT - (rows - 1) * gap) / rows).coerceIn(LEAST_THING, if (named) 92f else 68f)
    val foot = free - rows * thing - maxOf(0, rows - 1) * gap
    val aside = (foot - gap) / 2 < LEAST_TRIGGER
    return TableLayout(
        edge, gap, say, inARow, rows, named, (inside - (inARow - 1) * gap) / inARow, thing, foot,
        aside, if (aside) (inside - gap) / 2 else inside, if (aside) foot else (foot - gap) / 2,
    )
}

/** The stall, in dp, from the top: points, what the seller says, what is for sale, one's own charms, what the picked one does with its button, other things and back to the table, the switches. */
class StallLayout(
    val edge: Float, val gap: Float, val say: Float, val goodWide: Float, val goodHigh: Float, val ownHigh: Float, val foot: Float,
    /** Between the button that buys and the one that leaves. */
    val apart: Float,
) {
    val high: Float get() = 2 * edge + POINTS + say + goodHigh + (if (ownHigh > 0) LABEL + ownHigh + 2 * gap else 0f) + foot + apart + BUTTON + TableLayout.SWITCHES + gap * 4

    companion object {
        const val POINTS = 40f
        const val BUTTON = 52f
        /** The line above one's own charms. */
        const val LABEL = 18f
    }
}

fun stallLayout(own: Int, wide: Float, high: Float): StallLayout {
    val small = high < 700
    val edge = if (small) 12f else 20f
    val gap = if (small) 6f else 10f
    val say = if (small) 40f else 64f
    val good = if (small) 78f else 104f
    val charm = if (own == 0) 0f else if (small) 54f else 72f
    val apart = 2 * gap + 2 // the gaps of the column, and a little more
    val rest = StallLayout(edge, gap, say, (wide - 2 * edge - 4 * gap) / 5, good, charm, 0f, apart)
    return StallLayout(edge, gap, say, rest.goodWide, good, charm, high - rest.high, apart)
}

/** The movement is made on the screen, and not with the phone. */
fun byFinger(move: Move, touchOnly: Boolean, canAim: Boolean): Boolean = move.touch || touchOnly || !canAim || move.job !in JOBS

/** These go to the side; all else goes up and down. */
fun liesAcross(job: String): Boolean = job in ACROSS
private val ACROSS = setOf("matches", "driver", "bag", "carbon", "chalk")

/** The kinds of the shells from the chamber to the last one seen; null: not seen. */
fun shellRow(known: List<Known>): List<String?> = (1..(known.maxOfOrNull { it.place } ?: 0)).map { at -> known.find { it.place == at }?.kind }

/** What was just learnt, and by what. */
data class Told(val job: String, val shell: Known)

/** Notices which shell a card, a magnifier or a die told of, to show it large, once. */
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
        val shell = table.known.firstOrNull { it !in before }
        if (shell != null || table.`do` == "choose") asked = null // told, or put back
        return shell?.let { Told(by, it) }
    }

    private companion object {
        val TELL = setOf("card", "magnifier", "dice")
    }
}
