package dev.phonetennis.controller.net

interface DirectListener {
    /** To be sent to the page by the server. */
    fun onAnswer(sdp: String)
    fun onOpen()
    fun onMessage(text: String)
    /** Once, also when it never came up. */
    fun onClosed()
}

interface DirectHandle {
    fun send(text: String)
    fun close()
}

/** Answers a page's offer of a line without the server between them. Returns at once; all calls of the listener come from other threads. */
interface DirectConnector {
    fun answer(offer: String, listener: DirectListener): DirectHandle
}

private val HOME = Regex("^a=candidate:\\S+ \\d+ udp \\d+ (10\\.\\d+|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d+\\.\\d+ \\d+ typ host\\b.*", RegexOption.IGNORE_CASE)

/** Only the addresses on a home network: nobody is told where this phone is on the internet. Null when there are none. */
fun homeOnly(sdp: String): String? {
    val lines = sdp.split("\r\n", "\n").filter { !it.startsWith("a=candidate") || HOME.matches(it) }
    return if (lines.any { it.startsWith("a=candidate") }) lines.joinToString("\r\n") else null
}
