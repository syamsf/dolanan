package dev.phonetennis.controller.ui

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em

private val LEAST = 9.dp

/** Text as large as its style and the phone's font size have it, or smaller, so that all of it is seen in the room there is and no word is broken; [most]: never larger, where several of them are side by side. */
@Composable
fun Fitted(text: String, style: TextStyle, color: Color, modifier: Modifier = Modifier, align: Alignment = Alignment.Center, weight: FontWeight = FontWeight.Black, most: Dp = Dp.Infinity) {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    BoxWithConstraints(modifier, align) {
        val room = constraints
        val shown = remember(text, style, room, density, most) {
            with(density) {
                fun at(px: Float): TextStyle = style.copy(fontSize = px.toSp(), lineHeight = 1.15.em, fontWeight = weight, textAlign = if (align == Alignment.CenterStart) TextAlign.Start else TextAlign.Center)
                fun fits(px: Float): Boolean {
                    val said = measurer.measure(text, at(px), constraints = Constraints(maxWidth = room.maxWidth))
                    return said.size.height <= room.maxHeight && said.multiParagraph.intrinsics.minIntrinsicWidth <= room.maxWidth
                }
                var px = minOf(style.fontSize.toPx(), most.toPx())
                while (px > LEAST.toPx() && !fits(px)) px *= 0.95f
                at(px)
            }
        }
        Text(text, color = color, style = shown)
    }
}
