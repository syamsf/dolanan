package dev.phonetennis.controller.session

/** A button on the screen that is held: pressed on the UI thread, read on the sensor thread. */
class HoldButton {
    @Volatile var down = false
        private set

    fun press() { down = true }

    fun release() { down = false }
}
