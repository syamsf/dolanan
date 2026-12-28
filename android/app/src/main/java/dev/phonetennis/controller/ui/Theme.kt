package dev.phonetennis.controller.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

val Court = Color(0xFF0E2B20)
val CourtLight = Color(0xFF17402F)
val Ball = Color(0xFFD9F24A)
val TeamA = Color(0xFFFF7A3D)
val TeamB = Color(0xFF3D8BFF)
val Good = Color(0xFF4ADE80)
val Warn = Color(0xFFFBBF24)

fun teamColor(team: Int?): Color = when (team) {
    0 -> TeamA
    1 -> TeamB
    else -> Color(0xFFB8C7BF)
}

private val scheme = darkColorScheme(
    primary = Ball,
    onPrimary = Court,
    background = Court,
    onBackground = Color(0xFFEAF3EE),
    surface = CourtLight,
    onSurface = Color(0xFFEAF3EE),
    secondary = CourtLight,
    onSecondary = Color(0xFFEAF3EE),
)

@Composable
fun TennisTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = scheme) {
        // Screens paint their own Court background instead of using a Surface, so without this
        // any Text that doesn't pick a colour falls back to black on dark green.
        CompositionLocalProvider(LocalContentColor provides scheme.onBackground, content = content)
    }
}

/** `scrolls`: what does not fit on a small phone with large letters can still be reached. */
@Composable
fun Screen(scrolls: Boolean = false, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxSize().background(Court).systemBarsPadding().then(if (scrolls) Modifier.verticalScroll(rememberScrollState()) else Modifier).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
        content = content,
    )
}

@Composable
fun CenteredMessage(text: String, detail: String? = null, onCancel: (() -> Unit)? = null) {
    Column(
        Modifier.fillMaxSize().background(Court).systemBarsPadding().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(text, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        if (detail != null) {
            Text(
                detail,
                Modifier.padding(top = 12.dp),
                style = MaterialTheme.typography.bodyLarge,
                color = Warn,
                textAlign = TextAlign.Center,
            )
        }
        if (onCancel != null) {
            androidx.compose.foundation.layout.Spacer(Modifier.padding(top = 16.dp))
            androidx.compose.material3.Button(onClick = onCancel) { Text(word("back")) }
        }
    }
}
