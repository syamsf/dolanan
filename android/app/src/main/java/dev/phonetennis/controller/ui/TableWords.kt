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
    "still" to ("Are you still there?" to "Kamu masih di sana?"),
    "choose" to ("What do you take?" to "Ambil yang mana?"),
    "deal" to ("New items: {n}" to "Barang baru: {n}"),
    "fullCall" to ("Your side is full: {n}" to "Mejamu penuh: {n}"),
    "fullSome" to ("{n} new, {x} did not fit. Use something first." to "{n} barang baru, {x} tidak muat. Pakai dulu barangmu."),
    "fullNone" to ("Nothing more fits. Use something first." to "Tidak ada yang muat lagi. Pakai dulu barangmu."),
    "do_magnifier" to ("Lift the phone to your eye and hold it" to "Angkat ponsel ke matamu dan tahan"),
    "do_magnifier_touch" to ("Slide up, and hold" to "Geser ke atas, lalu tahan"),
    "do_tea" to ("Lift the phone and drink" to "Angkat ponsel lalu minum"),
    "do_tea_touch" to ("Slide up, and hold" to "Geser ke atas, lalu tahan"),
    "do_matches" to ("Strike it: one quick stroke sideways" to "Gesek cepat ke samping"),
    "do_matches_touch" to ("Swipe sideways, quickly" to "Usap cepat ke samping"),
    "do_saw" to ("Saw back and forth" to "Gergaji bolak-balik"),
    "do_saw_touch" to ("Slide back and forth" to "Geser bolak-balik"),
    "do_cuffs" to ("Snap it down, twice" to "Hentakkan ke bawah, dua kali"),
    "do_cuffs_touch" to ("Swipe down, twice" to "Usap ke bawah, dua kali"),
    "do_coin" to ("Flick it up" to "Lempar ke atas"),
    "do_coin_touch" to ("Flick up" to "Usap cepat ke atas"),
    "do_card" to ("Turn the phone over, and back" to "Balik ponselnya, lalu kembalikan"),
    "do_card_touch" to ("Slide up, then down" to "Geser ke atas, lalu ke bawah"),
    "do_glove" to ("Reach out, then snatch it back" to "Julurkan tangan, lalu tarik cepat"),
    "do_glove_touch" to ("Slide up, then pull down" to "Geser ke atas, lalu tarik ke bawah"),
    "do_remedy" to ("Shake it four times" to "Kocok empat kali"),
    "do_remedy_touch" to ("Slide up and down, four times" to "Geser naik turun, empat kali"),
    "do_pump" to ("Pull the phone back, then push" to "Tarik ponsel, lalu dorong"),
    "do_pump_touch" to ("Slide down, then up" to "Geser ke bawah, lalu ke atas"),
    "do_flame" to ("Lower the flame to your lamp, gently" to "Turunkan apinya ke lampumu, pelan-pelan"),
    "do_flame_touch" to ("Slide down slowly, and hold" to "Geser pelan ke bawah, lalu tahan"),
    "magnifier" to ("Magnifier" to "Kaca pembesar"),
    "magnifier_" to ("See the shell in the chamber. Only you." to "Lihat peluru di kamar senapan. Hanya kamu."),
    "tea" to ("Iced tea" to "Es teh"),
    "tea_" to ("Drink it, then pump that shell out." to "Minum, lalu buang peluru itu."),
    "matches" to ("Matches" to "Korek api"),
    "matches_" to ("Light one of your lamps again." to "Nyalakan lagi satu lampumu."),
    "saw" to ("Saw" to "Gergaji"),
    "saw_" to ("The next live shot takes one lamp more." to "Tembakan tajam berikutnya memadamkan satu lampu lebih banyak."),
    "cuffs" to ("Cuffs" to "Borgol"),
    "cuffs_" to ("Dalang misses his next turn." to "Dalang kehilangan giliran berikutnya."),
    "coin" to ("Coin" to "Koin"),
    "coin_" to ("Turns the shell in the chamber: live to blank, blank to live." to "Membalik peluru di kamar senapan: tajam jadi hampa, hampa jadi tajam."),
    "card" to ("Fortune card" to "Kartu ramalan"),
    "card_" to ("Tells you what one later shell is." to "Memberi tahu jenis satu peluru berikutnya."),
    "glove" to ("Sticky glove" to "Sarung lengket"),
    "glove_" to ("Take something of his and use it at once." to "Ambil satu barangnya dan langsung pakai."),
    "remedy" to ("Old remedy" to "Jamu tua"),
    "remedy_" to ("Two lamps more, or one less. Nobody knows which." to "Dua lampu menyala, atau satu padam. Tidak ada yang tahu."),
    "sawn_already" to ("Sawn off already" to "Larasnya sudah terpotong"),
    "no_tied" to ("He is cuffed already" to "Dia sudah diborgol"),
    "no_freed" to ("He has just missed a turn" to "Dia baru saja kehilangan giliran"),
    "no_last" to ("Only one shell is left" to "Pelurunya tinggal satu"),
    "no_known" to ("You know all of them already" to "Kamu sudah tahu semuanya"),
    "no_dark" to ("No lamp lights any more" to "Lampu tidak bisa menyala lagi"),
    "no_steal" to ("He has nothing you could use now" to "Tidak ada barangnya yang bisa kamu pakai sekarang"),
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
    "inGo" to ("In they go, one by one." to "Dimasukkan satu per satu."),
    // Only here.
    "paused" to ("Paused" to "Dijeda"),
    "k_live" to ("Live" to "Tajam"),
    "k_blank" to ("Blank" to "Hampa"),
    "inChamber" to ("In the chamber" to "Di kamar senapan"),
    "shellNo" to ("Shell number {n}" to "Peluru nomor {n}"),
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
