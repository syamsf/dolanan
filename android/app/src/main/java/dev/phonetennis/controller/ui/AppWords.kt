package dev.phonetennis.controller.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.session.Said
import kotlinx.serialization.json.JsonPrimitive

/** The app's own sentences, in English and Indonesian. Those of the table are in TableWords.kt; the screens of tennis, badminton and the sword duel are in English. */
internal val APP_WORDS: Map<String, Pair<String, String>> = mapOf(
    // Joining
    "scan" to ("Scan code" to "Pindai kode"),
    "address" to ("Address" to "Alamat"),
    "room" to ("Room" to "Ruang"),
    "name" to ("Name" to "Nama"),
    "leftHanded" to ("Left-handed" to "Kidal"),
    "join" to ("Join" to "Ikut main"),
    "back" to ("Back to join" to "Kembali ke awal"),
    "badAddress" to ("Enter the address like 192.168.1.5:5173" to "Tulis alamatnya seperti 192.168.1.5:5173"),
    "badRoom" to ("The room code is 4 letters" to "Kode ruang terdiri dari 4 huruf"),
    "noName" to ("Enter your name" to "Tulis namamu"),
    "notOurs" to ("That isn't a Dolanan code" to "Itu bukan kode Dolanan"),
    "noScanner" to ("Scanner isn't available on this phone \u2014 enter the address and room by hand" to "Pemindai tidak ada di ponsel ini \u2014 tulis sendiri alamat dan ruangnya"),
    // A game of quick moves
    "moveWrong" to ("Hold on tight.\n\nLeft and right mixed up? Point the phone at the screen and press a volume button." to "Pegang erat-erat.\n\nKiri dan kanan tertukar? Arahkan HP ke layar, lalu tekan tombol volume."),
    "padRun" to ("Thumb here" to "Jempol di sini"),
    "padTurn" to ("Slide to aim" to "Geser untuk membidik"),
    "backAgain" to ("Back once more to leave" to "Kembali sekali lagi untuk keluar"),
    "noTurn" to ("This phone can\u2019t tell how it is turned, so it can\u2019t play this one." to "HP ini tidak bisa merasakan putarannya, jadi tidak bisa memainkan ini."),
    // The line to the laptop
    "connecting" to ("Connecting\u2026" to "Menyambung\u2026"),
    "reconnecting" to ("Reconnecting\u2026" to "Menyambung lagi\u2026"),
    "noLaptop" to (
        "Can't reach the laptop at {address}. Rescan the code on the laptop, and check this phone is on the same Wi-Fi."
            to "Laptop di {address} tidak bisa dihubungi. Pindai lagi kode di laptop, dan pastikan ponsel ini memakai Wi-Fi yang sama."
        ),
    "noGame" to (
        "Can't reach the game. Check this phone's internet, or ask your friend for a new link."
            to "Game-nya tidak bisa dihubungi. Periksa internet ponsel ini, atau minta tautan baru ke temanmu."
        ),
    "noSuchAddress" to ("That address doesn't work" to "Alamat itu tidak bisa dipakai"),
    "noRoom" to ("Room not found \u2014 check the code on the big screen" to "Ruangnya tidak ada \u2014 periksa kode di layar besar"),
    "full" to ("This game already has 4 players" to "Permainan ini sudah berisi 4 pemain"),
    "hostLeft" to ("Game closed on the big screen" to "Game sudah ditutup di layar besar"),
    "oldGame" to ("Update the laptop game" to "Perbarui game di laptop"),
    "oldApp" to ("Update the app \u2014 ask the host for the latest APK" to "Perbarui aplikasi ini \u2014 minta APK terbaru ke tuan rumah"),
    "noGyroscope" to ("This phone has no gyroscope, so it can't be used as a racket" to "Ponsel ini tidak punya giroskop, jadi tidak bisa dipakai sebagai raket"),
    // Bowling and archery
    "paused" to ("Paused" to "Dijeda"),
    "yourTurn" to ("Your turn" to "Giliranmu"),
    "computersTurn" to ("The computer\u2019s turn" to "Giliran komputer"),
    "watch" to ("Watch the screen" to "Lihat layar"),
    "holdTight" to ("Hold on tight to your phone!" to "Pegang ponselmu erat-erat!"),
    "holdSwing" to ("Hold, then swing" to "Tahan, lalu ayunkan"),
    "swingNow" to ("Swing!" to "Ayunkan!"),
    "skip" to ("Skip" to "Lewati"),
    "move" to ("Move" to "Geser"),
    "turn" to ("Turn" to "Putar"),
    "cannotAim" to ("This phone can\u2019t tell how it is turned, so it can\u2019t aim." to "Ponsel ini tidak tahu arahnya, jadi tidak bisa membidik."),
    "stringHow" to (
        "Hold the phone up like a bow, its back to the TV.\n\nFinger on the dot, slide it down, aim with the phone, lift to shoot."
            to "Pegang ponsel seperti busur, punggungnya ke TV.\n\nJari di titik, geser ke bawah, bidik dengan ponsel, angkat untuk memanah."
        ),
    "fullPull" to ("Full pull" to "Tarikan penuh"),
    "putBack" to ("Lift now to put the arrow back" to "Angkat sekarang untuk membatalkan"),
    "letDown" to ("Lift now to cancel" to "Angkat sekarang untuk membatalkan"),
    "pulling" to ("Pull\u2026" to "Tarik\u2026"),
    // Waiting, and afterwards
    "player" to ("Player {n}" to "Pemain {n}"),
    "teamA" to ("Team A" to "Tim A"),
    "teamB" to ("Team B" to "Tim B"),
    "noTeam" to ("No team yet" to "Belum ada tim"),
    "bench" to ("On the bench" to "Di bangku cadangan"),
    "recalibrate" to ("Recalibrate" to "Kalibrasi ulang"),
    "waiting" to ("Waiting for the host\u2026" to "Menunggu tuan rumah\u2026"),
    "leave" to ("Leave" to "Keluar"),
    "howWasIt" to ("How was that?" to "Bagaimana tadi?"),
    "thanks" to ("Thanks!" to "Makasih!"),
    "easy" to ("Too easy" to "Terlalu mudah"),
    "right" to ("About right" to "Pas"),
    "hard" to ("Too hard" to "Terlalu sulit"),
    // Getting to know the hand
    "holdTitle" to ("Screen to the TV, camera to you" to "Layar ke TV, kamera ke arahmu"),
    "gripTitle" to ("Get into your grip and pause" to "Pegang seperti raket, lalu diam"),
    "swingTitle" to ("Now swing a forehand" to "Sekarang ayunkan forehand"),
    "hold" to (
        "Hold it upright, top edge up, and keep still until it buzzes: you can't read it then, so wait for the buzz. Then take your grip like a racket, keep still until it buzzes again, and swing a forehand."
            to "Pegang tegak, sisi atas di atas, dan diam sampai bergetar: layarnya tidak terlihat olehmu, jadi tunggu getarannya. Lalu pegang seperti raket, diam sampai bergetar lagi, dan ayunkan forehand."
        ),
    "grip" to (
        "The bottom end is the handle, the top edge is the racket's head. Either side may face forward. Keep still until it buzzes again."
            to "Ujung bawah jadi gagang, sisi atas jadi kepala raket. Sisi mana pun boleh menghadap ke depan. Diam sampai bergetar lagi."
        ),
    "swing" to (
        "Swing it like you're hitting the ball. The bottom end is the handle; either side may face forward."
            to "Ayunkan seperti memukul bola. Ujung bawah jadi gagang; sisi mana pun boleh menghadap ke depan."
        ),
    "harder" to ("Didn't catch that \u2014 swing a bit harder" to "Belum terbaca \u2014 ayunkan sedikit lebih kuat"),
    "startOver" to ("Start over" to "Ulangi dari awal"),
)

fun Said.told(indonesian: Boolean): String = tell(key, parts.mapValues { JsonPrimitive(it.value) }, indonesian, APP_WORDS) ?: key

/** Whether this phone speaks Indonesian now. */
val LocalIndonesian = staticCompositionLocalOf { false }

/** One of the app's own sentences, in the language of this phone. */
@Composable
fun word(key: String, vararg parts: Pair<String, String>): String = Said(key, parts.toMap()).told(LocalIndonesian.current)

/** For the left hand or not, and next to it the language; below it where the letters are too large for one row. */
@Composable
fun HandAndLanguage(left: Boolean, onLeft: (Boolean) -> Unit, onPick: (indonesian: Boolean) -> Unit) {
    FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Switch(checked = left, onCheckedChange = onLeft)
            Text(word("leftHanded"))
        }
        LanguageSwitch(onPick)
    }
}

/** ID or EN. */
@Composable
private fun LanguageSwitch(onPick: (indonesian: Boolean) -> Unit) {
    val indonesian = LocalIndonesian.current
    Row(Modifier.clip(RoundedCornerShape(12.dp)).background(CourtLight)) {
        for ((name, id) in listOf("ID" to true, "EN" to false)) {
            val on = indonesian == id
            Text(
                name,
                Modifier.clip(RoundedCornerShape(12.dp)).background(if (on) Ball else CourtLight).clickable { onPick(id) }.padding(horizontal = 18.dp, vertical = 14.dp),
                color = if (on) Court else Good, style = MaterialTheme.typography.labelLarge,
            )
        }
    }
}
