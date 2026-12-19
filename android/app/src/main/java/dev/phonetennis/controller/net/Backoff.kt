package dev.phonetennis.controller.net

/** Reconnect delay: 1 s for the first 10 s after a drop, then 3 s. */
fun reconnectDelayMs(sinceDropMs: Long): Long = if (sinceDropMs < 10_000) 1000 else 3000
