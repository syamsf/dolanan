package dev.phonetennis.controller.net

import android.content.Context
import android.net.wifi.WifiManager
import android.os.Build

/**
 * Keeps the phone's Wi-Fi out of power save while the app is on screen. In power save the access
 * point holds packets for the phone and delivers them in batches, which added 100–600 ms of lag
 * to the laptop's messages in testing. On Android 10+ this is the low-latency lock, which the
 * system only honours while the app is in the foreground with the screen on; older phones get
 * the high-performance lock, so [release] must run when the app leaves the screen.
 */
class LowLatencyWifi(context: Context) {
    private val lock: WifiManager.WifiLock? =
        (context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager)
            ?.createWifiLock(mode(), "phonetennis:play")
            ?.apply { setReferenceCounted(false) }

    fun acquire() {
        lock?.takeUnless { it.isHeld }?.acquire()
    }

    fun release() {
        lock?.takeIf { it.isHeld }?.release()
    }

    private companion object {
        @Suppress("DEPRECATION") // HIGH_PERF is the only option before API 29
        fun mode(): Int =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) WifiManager.WIFI_MODE_FULL_LOW_LATENCY
            else WifiManager.WIFI_MODE_FULL_HIGH_PERF
    }
}
