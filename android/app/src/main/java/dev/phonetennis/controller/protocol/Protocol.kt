package dev.phonetennis.controller.protocol

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

// Clock contract: phone times (Swing.t, ServeReady.t, Pong.p) are milliseconds on one
// monotonic phone clock. On Android that is SystemClock.elapsedRealtimeNanos() / 1e6.
// Swing and serve times come from the triggering sensor event, converted to that clock.
// The host converts them to its own clock with its clock-offset estimate.

const val PROTOCOL_VERSION = 4

private val SIDES = setOf("fore", "back", "auto")
private val SHOTS = setOf("flat", "topspin", "lob", "slice")
private val SCREENS = setOf("lobby", "match", "paused", "results")
private val QUALITIES = setOf("perfect", "good", "weak")
private val WAYS = -1..1
private const val MAX_DPS = 3000.0
private const val MAX_TRACE = 600
private const val MAX_BLADE = 60
private const val MAX_SDP = 3500
private const val MAX_PASS = 200
private val ADDRESS = Regex("^((25[0-5]|2[0-4]\\d|1?\\d?\\d)(\\.(?!$)|$)){4}$")
private val FELT = setOf("easy", "right", "hard")
private val CLIENT_ID = Regex("^[A-Za-z0-9-]{1,64}$")
private val CHOICE = Regex("^[a-z]{1,8}(:[0-9]{1,6})?(:down|:up)?$")
private val BUTTON = Regex("^[a-z]{1,8}(:[0-9]{1,6})?$")
private val DRAGS = setOf("stick", "turn")
private const val MAX_BUTTONS = 4
private val ROOM = Regex("^[A-Z]{4}$")

private val json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
}

/** Aim debug signals attached to a swing while the host is calibrating; every field is optional. */
@Serializable
data class SwingDbg(
    val peak: Double? = null,
    val tilt: Double? = null,
    val faceElev: Double? = null,
    val elev: Double? = null,
    val zHeading: Double? = null,
    val zHoriz: Double? = null,
    val faceAt: Double? = null,
    val travel: Double? = null,
    val tipDir: Double? = null,
    val fwd: Double? = null,
    /** The phone top's vertical travel at contact, degrees, + = up. */
    val rise: Double? = null,
    val anchored: Boolean? = null,
)

/** What this phone is, so the match records can tell two players with one name apart. */
@Serializable
data class Device(val model: String, val android: String, val app: String)

// phone -> server
@Serializable
sealed interface PhoneMsg {
    @Serializable @SerialName("join")
    data class Join(val v: Int, val room: String, val name: String, val clientId: String, val device: Device? = null) : PhoneMsg

    @Serializable @SerialName("swing")
    data class Swing(
        val t: Double, val power: Double, val side: String, val shot: String, val aim: Double? = null, val tip: Double? = null,
        val dbg: SwingDbg? = null,
        /** Where the racket (the phone's top edge) points at contact, degrees from the forward anchor, + = right. */
        val point: Double? = null,
        /** The drop-shot button was held; null when not. */
        val drop: Boolean? = null,
        /**
         * Compass headings at contact, degrees, + = to the right, only good for comparing swings: where the racket points,
         * and where its tip travels. The laptop finds out by itself where straight ahead is.
         */
        val head: Double? = null,
        val way: Double? = null,
    ) : PhoneMsg

    @Serializable @SerialName("swingFollow")
    data class SwingFollow(val t: Double, val follow: Double? = null, val tipEnd: Double? = null) : PhoneMsg

    @Serializable @SerialName("serveReady")
    data class ServeReady(val t: Double) : PhoneMsg

    @Serializable @SerialName("pickTeam")
    data class PickTeam(val team: Int) : PhoneMsg

    /** Step aside and turn, + = right, until the next one; [t] is when. */
    @Serializable @SerialName("aim")
    data class Aim(val move: Int, val turn: Int, val t: Double? = null) : PhoneMsg

    /** While the throw button is held, how far the arm is: 0 ready, 1 fully back, then towards 2 swinging forward; null = let go. */
    @Serializable @SerialName("arm")
    data class Arm(val swing: Double? = null) : PhoneMsg

    /**
     * The arm swung a ball: how fast at [t], deg/s; how far the wrist turned meanwhile, degrees, + = to the left;
     * and the compass heading of the swing, only good for comparing throws.
     */
    @Serializable @SerialName("throw")
    data class Throw(val t: Double, val dps: Double, val twist: Double, val dir: Double? = null) : PhoneMsg

    /** The turning rates around the throw at [t]: x y z in deg/s for every [step] ms, from the turn (w x y z) [q]. */
    @Serializable @SerialName("throwTrace")
    data class ThrowTrace(val t: Double, val q: List<Double>, val step: Double, val g: List<Int>) : PhoneMsg

    /** While a finger holds the bow's string: how far back it is, 0..1, and the phone's turn (w x y z) in a world whose z is up. */
    @Serializable @SerialName("draw")
    data class Draw(val t: Double, val pull: Double, val q: List<Double>) : PhoneMsg

    /** The finger left the string; [pull] 0: broken off, not to be a shot. */
    @Serializable @SerialName("loose")
    data class Loose(val t: Double, val pull: Double) : PhoneMsg

    /**
     * While the phone is a sword: its turn (w x y z) at [t] in a world whose z is up, and in [g] six numbers for each reading, [step] ms apart,
     * the last one at [t]: turning about its x y z, deg/s, and the push along them without gravity, cm/s2.
     */
    @Serializable @SerialName("blade")
    data class Blade(val t: Double, val q: List<Double>, val step: Double, val g: List<Int>) : PhoneMsg

    /** No need to see the computer's turn. */
    @Serializable @SerialName("skip")
    data object Skip : PhoneMsg

    /**
     * The thumb on the pad at [t], + = to the right and up. On a stick: how far it is pushed, each -1..1; on a pad that turns something: how far thumbs went
     * there in all since the app joined, in widths of the pad, so that one that is lost does not matter.
     */
    @Serializable @SerialName("pad")
    data class Pad(val t: Double, val x: Double, val y: Double) : PhoneMsg

    /** Something was chosen: at a table `item:3`, `at:2`, `take:14`, `use`, `back`, `touch` or `skip`; or a button of the pad, with `:down` and `:up` behind it if it is one to hold. */
    @Serializable @SerialName("choose")
    data class Choose(val what: String) : PhoneMsg

    /** ... and a finger moves what the phone should, at [t]: from -1, back, to 1, forward. */
    @Serializable @SerialName("slide")
    data class Slide(val t: Double, val x: Double) : PhoneMsg

    /** How the match felt: easy, right or hard. Asked by [ToPhone.State.ask]. */
    @Serializable @SerialName("felt")
    data class Felt(val felt: String) : PhoneMsg

    @Serializable @SerialName("pong")
    data class Pong(val id: Double, val h0: Double, val p: Double) : PhoneMsg

    /** The answer to the page's offer [id] of a direct line: WebRTC, with all of the phone's addresses on its Wi-Fi in [sdp]. */
    @Serializable @SerialName("direct")
    data class Direct(val id: Int, val sdp: String) : PhoneMsg

    @Serializable @SerialName("ready")
    data object Ready : PhoneMsg
}

/** Many a second, for as long as it lasts: it goes one way only, as one that is lost is made up for by the next. All else goes both ways. */
val PhoneMsg.streams: Boolean
    get() = this is PhoneMsg.Draw || this is PhoneMsg.Blade || this is PhoneMsg.Pad

/** [n]: its number, so that the page knows the copies that came by the direct line and by the server for the same message. */
fun encode(m: PhoneMsg, n: Int? = null): String {
    val raw = json.encodeToString(PhoneMsg.serializer(), m)
    return if (n == null) raw else raw.dropLast(1) + ",\"n\":$n}"
}

/** Mirrors the server's validation; exists so the shared fixtures can be checked. */
fun decodePhoneMsg(raw: String): PhoneMsg? {
    val m = try { json.decodeFromString(PhoneMsg.serializer(), raw) } catch (_: IllegalArgumentException) { return null }
    val ok = when (m) {
        is PhoneMsg.Join -> ROOM.matches(m.room.trim().uppercase()) && CLIENT_ID.matches(m.clientId)
        is PhoneMsg.Swing -> m.power in 0.0..1.0 && m.side in SIDES && m.shot in SHOTS &&
            (m.aim == null || m.aim in -90.0..90.0) && (m.tip == null || m.tip in -90.0..90.0) &&
            (m.point == null || m.point in -180.0..180.0) &&
            (m.head == null || m.head in -180.0..180.0) && (m.way == null || m.way in -180.0..180.0)
        is PhoneMsg.PickTeam -> m.team == 0 || m.team == 1
        is PhoneMsg.Felt -> m.felt in FELT
        is PhoneMsg.Aim -> m.move in WAYS && m.turn in WAYS
        is PhoneMsg.Throw -> m.dps in 0.0..MAX_DPS && (m.dir == null || m.dir in -180.0..180.0)
        is PhoneMsg.ThrowTrace -> m.q.size == 4 && m.g.size % 3 == 0 && m.g.size <= MAX_TRACE
        is PhoneMsg.Draw -> m.pull in 0.0..1.0 && m.q.size == 4
        is PhoneMsg.Loose -> m.pull in 0.0..1.0
        is PhoneMsg.Blade -> m.q.size == 4 && m.step in 1.0..50.0 && m.g.isNotEmpty() && m.g.size % 6 == 0 && m.g.size <= MAX_BLADE
        is PhoneMsg.Choose -> CHOICE.matches(m.what)
        is PhoneMsg.Slide -> m.x in -1.0..1.0
        is PhoneMsg.Pad -> m.x.isFinite() && m.y.isFinite()
        is PhoneMsg.Direct -> m.sdp.length in 1..MAX_SDP
        is PhoneMsg.SwingFollow, is PhoneMsg.ServeReady, is PhoneMsg.Pong, is PhoneMsg.Arm, PhoneMsg.Ready, PhoneMsg.Skip -> true
    }
    return if (ok) m else null
}

/** A thing on the table; [no]: the key of why it cannot be used now. [of]: with several others, whose it is, by the order of their names. */
@Serializable
data class Item(val id: Int, val kind: String, val no: String? = null, val of: Int? = null)

/** A movement of the hand: how far it is, [k] 0..1; whether a finger may do it, and whether the thing may be put [back]. */
@Serializable
data class Move(val job: String, val k: Double, val touch: Boolean, val back: Boolean)

/** A sentence as a key and its parts: the phone has its own language. */
@Serializable
data class Say(val key: String, val parts: Map<String, JsonPrimitive> = emptyMap())

/** A shell this player has seen: its place from 1, the chamber, and live, blank, gold, salt, honey or echo. */
@Serializable
data class Known(val place: Int, val kind: String)

/** For sale: [kind] is charm, item, shell or lamp, and [what] it is. [price] 0: a gift. [no]: the key of why it cannot be bought now. */
@Serializable
data class Good(val id: Int, val kind: String, val what: String, val price: Long, val sold: Boolean, val no: String? = null)

/** A charm of one's own, and what it would bring. [kept]: it cannot be sold. */
@Serializable
data class Own(val what: String, val sell: Long, val kept: Boolean = false)

/** At the stall (points grow beyond what an Int holds in a very long run): one's [points], what is for sale, what other things cost ([fresh]), and one's own charms from left to right. Among friends it is open for all at once, for [left] more seconds, and [ready]: one is done. */
@Serializable
data class Stall(val points: Long, val fresh: Long, val goods: List<Good>, val own: List<Own>, val left: Int? = null, val ready: Boolean = false)

/** A night is won: home with so many [points], or on? [next]: to another night, the dawn, or his seat. */
@Serializable
data class Ask(val night: Int, val points: Long, val next: String? = null)

/** The line of the story that is told now, and whether it is the [last] one. */
@Serializable
data class Tale(val key: String, val last: Boolean = false)

/** What one is dared to, self or bare, and whether one has [taken] it. */
@Serializable
data class Dare(val which: String, val taken: Boolean = false)

/** The black charm that is offered, for a lamp in every round. */
@Serializable
data class Bargain(val what: String)

/** What waits for one: the kind of [trap] under one's own cloth, and a [doll]. */
@Serializable
data class Lies(val trap: String? = null, val doll: Boolean = false)

/**
 * What the phone shows in a game at a table: [do] is choose, take, move, watch, stall, ask, dare, bargain, tale, kind (live or blank?), thing (which of [others] goes?) or whom (which of [aims]?); the last three are asked [about] a thing. [clock]: seconds until the gun goes off at oneself. [lamps]: lit and all, of each player, one's own first. [aims]: the
 * slots that may be shot at, oneself last. [others]: what a glove may take, and for how many more seconds, [left]. [full]: how many things one has, and may have.
 * [blind]: chili in the eyes: one knows nothing about the shells. [dare]: asked now, or taken and still to be kept. [echo]: the next shell that is fired counts twice.
 * [names]: what the others are called, in the order of their [lamps]; none against Dalang. [who]: with several others their slots, in that order. [out]: one is out, or not in this round, and has no lamps at all then. [pot]: one's own points, among friends with a stall.
 * [told]: live and blank ones of this load, while the laptop does not say so, because somebody there must not know.
 */
@Serializable
data class Table(
    val `do`: String, val lamps: List<List<Int>>, val items: List<Item>, val aims: List<Int>, val move: Move? = null, val say: Say? = null,
    val others: List<Item> = emptyList(), val left: Int? = null, val known: List<Known> = emptyList(), val full: List<Int>? = null,
    val clock: Int? = null, val stall: Stall? = null, val ask: Ask? = null,
    val about: String? = null, val lies: Lies? = null, val blind: Boolean = false,
    val dare: Dare? = null, val bargain: Bargain? = null, val tale: Tale? = null, val echo: Boolean = false, val names: List<String> = emptyList(),
    val who: List<Int> = emptyList(), val out: Boolean = false, val pot: Long? = null, val told: List<Int>? = null,
)

/** A button for a thumb: [text] in English and Indonesian. [hold]: the game wants to know when it is let go, too. [main]: the one that matters most. */
data class PadButton(val id: String, val text: List<String>, val hold: Boolean = false, val main: Boolean = false)

/** What the thumbs have on the screen in a game of quick moves: [drag] is stick (to run), turn (to aim) or null, and up to four [buttons]. */
@Serializable(PadReader::class)
data class TouchPad(val drag: String? = null, val buttons: List<PadButton> = emptyList()) {
    val isEmpty: Boolean get() = drag == null && buttons.isEmpty()
}

/** Takes from a newer game what this app knows, and leaves out the rest: a button it cannot read must not cost the whole message. */
internal object PadReader : KSerializer<TouchPad> {
    override val descriptor: SerialDescriptor = JsonElement.serializer().descriptor

    override fun deserialize(decoder: Decoder): TouchPad {
        val o = (decoder as JsonDecoder).decodeJsonElement() as? JsonObject ?: return TouchPad()
        val buttons = (o["buttons"] as? JsonArray).orEmpty().mapNotNull(::button).distinctBy { it.id }.take(MAX_BUTTONS)
        return TouchPad(word(o["drag"])?.takeIf { it in DRAGS }, buttons)
    }

    private fun button(e: JsonElement): PadButton? {
        val o = e as? JsonObject ?: return null
        val id = word(o["id"])?.takeIf(BUTTON::matches) ?: return null
        val text = (o["text"] as? JsonArray)?.mapNotNull(::word)?.takeIf { it.size == 2 } ?: return null
        return PadButton(id, text, hold = yes(o["hold"]), main = yes(o["main"]))
    }

    private fun word(e: JsonElement?): String? = (e as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun yes(e: JsonElement?): Boolean = (e as? JsonPrimitive)?.takeUnless { it.isString }?.booleanOrNull == true

    override fun serialize(encoder: Encoder, value: TouchPad) = throw UnsupportedOperationException()
}

// server/host -> phone
@Serializable
sealed interface ToPhone {
    @Serializable @SerialName("joined")
    data class Joined(val room: String) : ToPhone

    @Serializable @SerialName("error")
    data class Error(val reason: String, val v: Int? = null) : ToPhone

    @Serializable @SerialName("state")
    data class State(
        val screen: String,
        val slot: Int?,
        val team: Int?,
        val score: String,
        val prompt: String?,
        val banner: String?,
        val debug: Boolean,
        /** A sport of throwing, and what this phone is for now: throw, steer (the golden ball that rolls), skip (the computer's turn) or watch. */
        val lane: String? = null,
        /** A sport with a bow, and what this phone is for now: shoot, skip (the computer's turn) or watch. */
        val bow: String? = null,
        /** A sport with a sword, and what this phone is for now: fight (it is one) or watch. */
        val sword: String? = null,
        /** ... or another game of quick moves: how to hold it, in English and Indonesian, in place of the words about a sword. */
        val how: List<String>? = null,
        /** ... and what it has there for the thumbs. */
        val pad: TouchPad? = null,
        /** A game at a table, and what this phone shows of it. */
        val table: Table? = null,
        /** A match with items, and what this player's side holds of them. */
        val items: Items? = null,
        /** Show the drop-shot button. */
        val drop: Boolean? = null,
        /** On the results: ask how hard the match felt. */
        val ask: Boolean? = null,
    ) : ToPhone

    @Serializable @SerialName("hit")
    data class Hit(
        val quality: String,
        /** What was special about it (smash, drop, save, offBalance, pins, strike, arrow, ten, cut, struck, block, blocked, splash, beat, click, bang, tick, item, full), for the vibration. */
        val kind: String? = null,
        /** Its number, when it comes by the direct line and by the server. */
        val n: Int? = null,
    ) : ToPhone

    /** From the public site: a server at [ip] that passes on what two say who have no direct way, with a password for a while. It comes anew in time. */
    @Serializable @SerialName("relay")
    data class Relay(val ip: String, val port: Int, val user: String, val pass: String) : ToPhone

    /** The page offers a direct line; [PhoneMsg.Direct] with the same [id] is the answer. */
    @Serializable @SerialName("direct")
    data class Direct(val id: Int, val sdp: String) : ToPhone

    /** [ok], on the direct line only: the page has heard this phone there lately. */
    @Serializable @SerialName("ping")
    data class Ping(val id: Double, val h0: Double, val ok: Boolean = false) : ToPhone
}

/** [held]: fire, wind, twin or glue, the older one first. [set]: the next hit uses them. [mix]: what the two are together (meteor, storm, trap, mirage), if that has a name. [full]: so is the meter, and holding the phone straight up makes the next hit the great shot; [great]: that was done. In a sport of turns [sent]: what a rival sent for this one, and [from]: who. */
@Serializable
data class Items(val held: List<String> = emptyList(), val set: Boolean = false, val mix: String? = null, val full: Boolean = false, val great: Boolean = false, val sent: List<String> = emptyList(), val from: String = "")

fun decodeToPhone(raw: String): ToPhone? {
    val m = try { json.decodeFromString(ToPhone.serializer(), raw) } catch (_: IllegalArgumentException) { return null }
    val ok = when (m) {
        is ToPhone.State ->
            m.screen in SCREENS && (m.team == null || m.team == 0 || m.team == 1) &&
                (m.prompt == null || m.prompt == "serve" || m.prompt == "serveSwing")
        is ToPhone.Hit -> m.quality in QUALITIES
        is ToPhone.Direct -> m.sdp.length in 1..MAX_SDP
        is ToPhone.Relay -> ADDRESS.matches(m.ip) && m.port in 1..65_535 && m.user.length in 1..MAX_PASS && m.pass.length in 1..MAX_PASS
        is ToPhone.Joined, is ToPhone.Error, is ToPhone.Ping -> true
    }
    return if (ok) m else null
}
