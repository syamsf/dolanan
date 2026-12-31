package dev.phonetennis.controller.session

import dev.phonetennis.controller.protocol.PadButton

/** What the buttons of the pad say to the game: that one was pressed, and of one to be held also when it was let go, or went away under the finger. */
class PadButtons(private val feel: () -> Unit = {}, private val say: (String) -> Unit) {
    private val held = mutableSetOf<String>()

    fun press(b: PadButton) {
        feel()
        if (!b.hold) return say(b.id)
        if (held.add(b.id)) say("${b.id}:down")
    }

    fun release(id: String) {
        if (held.remove(id)) say("$id:up")
    }

    /** Those that are there now. */
    fun shown(all: List<PadButton>) {
        for (id in held.toList()) if (all.none { it.id == id && it.hold }) release(id)
    }
}
