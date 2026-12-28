package dev.phonetennis.controller.ui

import java.text.NumberFormat
import java.util.Locale
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.longOrNull

/** What the laptop sends as keys, in English and Indonesian: the same as protocol-fixtures/table-words.json, which a test sees to. */
private val WORDS: Map<String, Pair<String, String>> = mapOf(
    "yourTurn" to ("Your turn. Use items, then shoot." to "Giliranmu. Pakai barang, lalu tembak."),
    "hisTurn" to ("Dalang\u2019s turn." to "Giliran Dalang."),
    "watch" to ("Watch the table" to "Lihat meja"),
    "inGo" to ("In they go, one by one." to "Dimasukkan satu per satu."),
    "do_saw" to ("Saw back and forth" to "Gergaji bolak-balik"),
    "do_pump" to ("Pull the phone back, then push" to "Tarik ponsel, lalu dorong"),
    "do_saw_touch" to ("Slide back and forth" to "Geser bolak-balik"),
    "do_pump_touch" to ("Slide down, then up" to "Geser ke bawah, lalu ke atas"),
    "saw" to ("Saw" to "Gergaji"),
    "saw_" to ("The next live shot takes one lamp more." to "Tembakan tajam berikutnya memadamkan satu lampu lebih banyak."),
    "sawn_already" to ("Sawn off already" to "Larasnya sudah terpotong"),
    "putBack" to ("Put it back" to "Taruh lagi"),
    "use" to ("Pick it up" to "Ambil"),
    "cancel" to ("Back" to "Kembali"),
    "atHim" to ("Dalang" to "Dalang"),
    "atMe" to ("Yourself" to "Diri sendiri"),
    "hold" to ("hold to shoot" to "tahan untuk menembak"),
    "goOn" to ("a blank: go on" to "hampa: lanjut"),
    "dalang" to ("Dalang" to "Dalang"),
    "you" to ("You" to "Kamu"),
    "touchOnly" to ("Touch only" to "Sentuhan saja"),
    // Only here.
    "paused" to ("Paused" to "Dijeda"),
    "leave" to ("Back once more to leave" to "Sekali lagi kembali untuk keluar"),
)
private val HOLE = Regex("""\{(\w+)\}""")

/** The sentence [key] with its [parts] put in: a number the way of the language, a part that is itself a word as that word. Null if it knows no such sentence. */
fun tell(key: String, parts: Map<String, JsonPrimitive>, indonesian: Boolean, words: Map<String, Pair<String, String>> = WORDS): String? {
    fun word(k: String): String? = words[k]?.let { if (indonesian) it.second else it.first }
    return word(key)?.replace(HOLE) { hole ->
        val part = parts[hole.groupValues[1]] ?: return@replace hole.value
        val n = if (part.isString) null else part.longOrNull
        if (n != null) NumberFormat.getIntegerInstance(if (indonesian) Locale.forLanguageTag("id-ID") else Locale.UK).format(n) else word(part.content) ?: part.content
    }
}

/** Java long called it "in". */
fun speaksIndonesian(language: String): Boolean = language == "id" || language == "in"
