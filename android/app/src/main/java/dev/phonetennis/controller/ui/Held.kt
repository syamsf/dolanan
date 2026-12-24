package dev.phonetennis.controller.ui

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput

/** Calls [onDown] and [onUp] as a finger holds this. One that slides off still holds it. Starts afresh with another [key]. */
fun Modifier.held(key: Any?, onDown: () -> Unit, onUp: () -> Unit): Modifier = pointerInput(key) {
    awaitEachGesture {
        awaitFirstDown()
        onDown()
        try {
            do {
                val event = awaitPointerEvent()
            } while (event.changes.any { it.pressed })
        } finally {
            onUp()
        }
    }
}
