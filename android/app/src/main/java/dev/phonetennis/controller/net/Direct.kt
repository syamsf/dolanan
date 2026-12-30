package dev.phonetennis.controller.net

import dev.phonetennis.controller.protocol.ToPhone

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

/** Answers a page's offer of a line without the game's server between them; by the [relay], if there is one, where no way leads there straight. Returns at once; all calls of the listener come from other threads. */
interface DirectConnector {
    fun answer(offer: String, relay: ToPhone.Relay?, listener: DirectListener): DirectHandle
}

private val HOME = Regex("^a=candidate:\\S+ \\d+ udp \\d+ (10\\.\\d+|192\\.168|172\\.(1[6-9]|2\\d|3[01]))\\.\\d+\\.\\d+ \\d+ typ host\\b.*", RegexOption.IGNORE_CASE)

/** Whether it is an end at our relay, which is at [relay]. */
private fun atRelay(line: String, relay: String?): Boolean {
    val w = line.split(' ')
    return relay != null && w.size >= 8 && w[2].equals("udp", ignoreCase = true) && w[4] == relay && w[6] == "typ" && w[7] == "relay"
}

private fun strange(line: String, relay: String?): Boolean = line.startsWith("a=candidate") && !HOME.matches(line) && !atRelay(line, relay)

/**
 * An offer without the addresses that are neither on a home network nor at our [relay]. This phone would knock there, and tell whoever made the page where it is on the
 * internet. A browser hides its own address behind a name: that goes too, as the phone learns the address from the browser's first packet.
 */
fun withoutStrangers(offer: String, relay: String?): String = offer.split("\r\n", "\n").filterNot { strange(it, relay) }.joinToString("\r\n")

private val HELD_FROM = Regex(" raddr \\S+ rport \\d+")

/** Only the addresses on a home network and at our [relay]: nobody is told where this phone is on the internet, nor from where it holds its end there. Null when there are none. */
fun homeOnly(sdp: String, relay: String?): String? {
    val lines = sdp.split("\r\n", "\n").filterNot { strange(it, relay) }.map { if (it.startsWith("a=candidate")) it.replace(HELD_FROM, " raddr 0.0.0.0 rport 0") else it }
    return if (lines.any { it.startsWith("a=candidate") }) lines.joinToString("\r\n") else null
}

/** Whether an [answer], as [homeOnly] leaves it, says all the ways that there can be: with a [relay] the end there too, which takes the longest. */
fun isFull(answer: String?, relay: String?): Boolean = answer != null && (relay == null || answer.lines().any { atRelay(it, relay) })
