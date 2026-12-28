package dev.phonetennis.controller.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.phonetennis.controller.AppViewModel
import dev.phonetennis.controller.protocol.ToPhone

@Composable
fun WaitingScreen(vm: AppViewModel, state: ToPhone.State?, connected: Boolean, name: String) {
    val left by vm.leftHanded.collectAsState()
    val team = state?.team
    Screen(scrolls = true) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(name, Modifier.weight(1f, fill = false), style = MaterialTheme.typography.headlineMedium)
            androidx.compose.foundation.layout.Box(
                Modifier.size(14.dp).clip(CircleShape).background(if (connected) Good else Warn),
            )
        }
        // A place but no team: a sport that everyone plays for themselves.
        val alone = team == null && state?.slot != null
        val player = state?.slot?.let { word("player", "n" to "${it + 1}") }
        Text(
            if (alone) player!! else when (team) { 0 -> word("teamA"); 1 -> word("teamB"); else -> word("noTeam") } + (player?.let { " · $it" } ?: ""),
            color = teamColor(team), style = MaterialTheme.typography.titleLarge,
        )
        if (!alone) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Button(
                onClick = { vm.session.pickTeam(0) }, enabled = connected,
                colors = ButtonDefaults.buttonColors(containerColor = TeamA, contentColor = Court),
                modifier = Modifier.weight(1f),
            ) { Text(word("teamA")) }
            Button(
                onClick = { vm.session.pickTeam(1) }, enabled = connected,
                colors = ButtonDefaults.buttonColors(containerColor = TeamB, contentColor = Court),
                modifier = Modifier.weight(1f),
            ) { Text(word("teamB")) }
        }
        HandAndLanguage(left, vm::setLeftHanded, vm::setIndonesian)
        TextButton(onClick = vm::recalibrate, enabled = connected) { Text(word("recalibrate")) }
        // The laptop has one word for this screen, in English: that they are on the bench.
        state?.banner?.let { Text(if (state.slot == null) word("bench") else it, color = Ball, style = MaterialTheme.typography.titleMedium) }
        Text(word(if (connected) "waiting" else "reconnecting"), textAlign = TextAlign.Center)
        TextButton(onClick = vm::leave) { Text(word("leave")) }
    }
}
