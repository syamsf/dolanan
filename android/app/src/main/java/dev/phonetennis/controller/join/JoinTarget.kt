package dev.phonetennis.controller.join

import java.net.URI

/** [key] is in the link of a game that is reached over the internet, which is always a safe connection. */
data class JoinTarget(val host: String, val port: Int, val room: String?, val key: String? = null) {
    val socketUrl: String
        get() = if (key == null) "ws://$host:$port/ws" else "wss://$host:$port/ws?key=$key"
}

/** Same cap as the host (protocol.ts truncates names to 12). */
const val MAX_NAME_LENGTH = 12

private val ROOM = Regex("^[A-Z]{4}$")
private const val LABEL = "[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
private val HOST = Regex("^(?=.{1,253}$)$LABEL(\\.$LABEL)*$")
private val KEY = Regex("^[A-Za-z0-9_-]{16,64}$")

fun normalizeRoom(text: String): String? =
    text.trim().uppercase().takeIf { ROOM.matches(it) }

fun parseAddress(text: String): Pair<String, Int>? {
    val t = text.trim()
    val i = t.lastIndexOf(':')
    if (i <= 0) return null
    val host = t.substring(0, i)
    if (!HOST.matches(host)) return null
    return validPort(t.substring(i + 1))?.let { host to it }
}

private fun validPort(s: String): Int? {
    if (s.isEmpty() || s.length > 5 || !s.all { it in '0'..'9' }) return null
    return s.toInt().takeIf { it in 1..65535 }
}

private fun query(uri: URI): Map<String, String>? = try {
    (uri.rawQuery ?: "").split('&').filter { it.contains('=') }.associate {
        val (k, v) = it.split('=', limit = 2)
        k to java.net.URLDecoder.decode(v, "UTF-8")
    }
} catch (_: IllegalArgumentException) {
    null
}

private fun key(q: Map<String, String>): String? = q["key"]?.takeIf { KEY.matches(it) }

fun parseJoinLink(text: String): JoinTarget? {
    val uri = try { URI(text.trim()) } catch (_: java.net.URISyntaxException) { return null }
    val scheme = uri.scheme
    val q = query(uri) ?: return null
    return when (scheme) {
        "http", "https" -> {
            val online = scheme == "https"
            val host = uri.host ?: return null
            val port = if (uri.port != -1) uri.port else if (online) 443 else 80
            if (port !in 1..65535 || uri.path != "/join" || !HOST.matches(host)) return null
            val room = normalizeRoom(q["room"] ?: return null) ?: return null
            JoinTarget(host, port, room, if (online) key(q) ?: return null else null)
        }
        "phonetennis" -> {
            val online = uri.host == "online"
            if (!online && uri.host != "join") return null
            val host = q["host"]?.takeIf { HOST.matches(it) } ?: return null
            val port = validPort(q["port"] ?: return null) ?: return null
            val room = normalizeRoom(q["room"] ?: return null) ?: return null
            JoinTarget(host, port, room, if (online) key(q) ?: return null else null)
        }
        else -> null
    }
}
