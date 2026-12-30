package dev.phonetennis.controller.session

import dev.phonetennis.controller.join.JoinTarget
import dev.phonetennis.controller.motion.Calibration
import dev.phonetennis.controller.motion.Vec3
import dev.phonetennis.controller.net.DirectConnector
import dev.phonetennis.controller.net.DirectHandle
import dev.phonetennis.controller.net.DirectListener
import dev.phonetennis.controller.net.WsConnector
import dev.phonetennis.controller.net.WsHandle
import dev.phonetennis.controller.net.WsListener
import dev.phonetennis.controller.protocol.Device
import dev.phonetennis.controller.protocol.PROTOCOL_VERSION
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.protocol.encode
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private class FakeSocket(val url: String, val listener: WsListener) : WsHandle {
    val sent = mutableListOf<String>()
    var closed = false
    override fun send(text: String): Boolean { sent += text; return true }
    override fun close() { closed = true }
}

private class FakeConnector : WsConnector {
    val sockets = mutableListOf<FakeSocket>()
    val connectTimes = mutableListOf<Long>()
    var now: () -> Long = { 0L }
    override fun connect(url: String, listener: WsListener): WsHandle {
        connectTimes += now()
        return FakeSocket(url, listener).also { sockets += it }
    }
}

private class FakeLine(val offer: String, val relay: ToPhone.Relay?, val listener: DirectListener) : DirectHandle {
    val sent = mutableListOf<String>()
    var closed = false
    override fun send(text: String) { sent += text }
    override fun close() { closed = true }
}

private class FakeDirect : DirectConnector {
    val lines = mutableListOf<FakeLine>()
    override fun answer(offer: String, relay: ToPhone.Relay?, listener: DirectListener) = FakeLine(offer, relay, listener).also { lines += it }
}

private fun offer(id: Int) = """{"type":"direct","id":$id,"sdp":"offer $id"}"""
private const val PING = """{"type":"ping","id":5,"h0":1,"ok":true}"""
/** The page has not heard this phone there lately. */
private const val DEAF_PING = """{"type":"ping","id":5,"h0":1}"""

private fun joined(room: String = "ABCD") = """{"type":"joined","room":"$room"}"""
private fun stateJson(screen: String) =
    """{"type":"state","screen":"$screen","slot":0,"team":0,"score":"0-0","prompt":null,"banner":null,"debug":false}"""

@OptIn(ExperimentalCoroutinesApi::class)
class PhoneSessionTest {
    private val target = JoinTarget("10.0.0.5", 5173, "ABCD")
    private val cal = Calibration(Vec3(0.0, 0.0, 9.8), Vec3(0.0, 1.0, 0.0))
    private val ready = encode(PhoneMsg.Ready)

    private fun TestScope.make(clock: (() -> Double)? = null): Pair<PhoneSession, FakeConnector> {
        val c = FakeConnector()
        c.now = { currentTime }
        return PhoneSession(c, clock ?: { currentTime.toDouble() }, backgroundScope) to c
    }

    @Test fun joinOpensUrlAndSendsJoin() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", null)
        assertEquals("ws://10.0.0.5:5173/ws", c.sockets[0].url)
        assertEquals(UiState.Connecting, s.ui.value)
        c.sockets[0].listener.onOpen()
        assertEquals(listOf(encode(PhoneMsg.Join(PROTOCOL_VERSION, "ABCD", "Ann", "cid-1"))), c.sockets[0].sent)
        assertTrue(c.sockets[0].sent[0].contains("\"v\":4"))
    }

    @Test fun aGameOverTheInternetIsJoinedSafelyWithItsKey() = runTest {
        val (s, c) = make()
        s.join(JoinTarget("a.trycloudflare.com", 443, "ABCD", "0123456789abcdef"), "Ann", "cid-1", null)
        assertEquals("wss://a.trycloudflare.com:443/ws?key=0123456789abcdef", c.sockets[0].url)
        c.sockets[0].listener.onClosed()
        assertEquals(UiState.Reconnecting("a.trycloudflare.com:443", unreachable = false, online = true), s.ui.value)
    }

    @Test fun aGameOverTheInternetThatStaysAwayIsGivenUp() = runTest {
        val c = FakeConnector()
        var now = 0.0
        val s = PhoneSession(c, { now }, backgroundScope)
        for ((key, gone) in listOf("0123456789abcdef" to true, null to false)) {
            now = 0.0
            s.join(JoinTarget("a.example", 443, "ABCD", key), "Ann", "cid-1", cal)
            c.sockets.last().listener.onOpen()
            c.sockets.last().listener.onMessage(joined())
            c.sockets.last().listener.onClosed()
            assertFalse((s.ui.value as UiState.Reconnecting).unreachable)
            now = GONE_MS
            advanceTimeBy(10_000); runCurrent()
            c.sockets.last().listener.onClosed()
            assertEquals(gone, (s.ui.value as UiState.Reconnecting).unreachable)
        }
    }

    @Test fun anAddressThatCannotBeIsSaidNotThrown() = runTest {
        val s = PhoneSession(object : WsConnector {
            override fun connect(url: String, listener: WsListener): WsHandle = throw IllegalArgumentException("Invalid URL host")
        }, { 0.0 }, backgroundScope)
        s.join(target, "Ann", "cid-1", null)
        assertTrue(s.ui.value is UiState.Fatal)
    }

    @Test fun joinSaysWhatThePhoneIs() = runTest {
        val c = FakeConnector()
        val device = Device("Pixel 9", "16", "1.1")
        val s = PhoneSession(c, { 0.0 }, backgroundScope, device)
        s.join(target, "Ann", "cid-1", null)
        c.sockets[0].listener.onOpen()
        assertEquals(listOf(encode(PhoneMsg.Join(PROTOCOL_VERSION, "ABCD", "Ann", "cid-1", device))), c.sockets[0].sent)
    }

    @Test fun secondJoinClosesOldSocket() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", null)
        c.sockets[0].listener.onOpen()
        s.join(JoinTarget("10.0.0.6", 5173, "WXYZ"), "Ann", "cid-1", null)
        assertTrue(c.sockets[0].closed)
        assertEquals(2, c.sockets.size)
        assertTrue(!c.sockets[1].closed)
        assertEquals("ws://10.0.0.6:5173/ws", c.sockets[1].url)
    }

    @Test fun leaveWhileConnectingClosesSocketAndReturnsToJoin() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", null)
        assertEquals(UiState.Connecting, s.ui.value)
        s.leave()
        assertTrue(c.sockets[0].closed)
        assertEquals(UiState.Join(null), s.ui.value)
    }

    @Test fun leaveWhileReconnectingStopsRetries() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", null)
        c.sockets[0].listener.onClosed()
        assertTrue(s.ui.value is UiState.Reconnecting)
        s.leave()
        advanceTimeBy(60_000)
        runCurrent()
        assertEquals(1, c.sockets.size)
        assertEquals(UiState.Join(null), s.ui.value)
    }

    @Test fun firstJoinThatNeverGetsInTurnsUnreachableAfterThreeTries() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        for (i in 1 until UNREACHABLE_AFTER) {
            c.sockets.last().listener.onClosed()
            assertEquals(UiState.Reconnecting("10.0.0.5:5173", unreachable = false), s.ui.value)
            advanceTimeBy(1_000); runCurrent()
        }
        c.sockets.last().listener.onClosed()
        assertEquals(UiState.Reconnecting("10.0.0.5:5173", unreachable = true), s.ui.value)
    }

    @Test fun dropsAfterGettingInNeverCountAsUnreachable() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        repeat(UNREACHABLE_AFTER + 2) {
            c.sockets.last().listener.onClosed()
            assertEquals(UiState.Reconnecting("10.0.0.5:5173", unreachable = false), s.ui.value)
            advanceTimeBy(1_000); runCurrent()
        }
    }

    @Test fun newJoinResetsTheUnreachableCount() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        repeat(UNREACHABLE_AFTER) {
            c.sockets.last().listener.onClosed()
            advanceTimeBy(1_000); runCurrent()
        }
        s.join(JoinTarget("192.168.1.20", 5173, "ABCD"), "Ann", "cid-1", cal)
        c.sockets.last().listener.onClosed()
        assertEquals(UiState.Reconnecting("192.168.1.20:5173", unreachable = false), s.ui.value)
    }

    @Test fun joinedCalibratedSendsReadyAndWaits() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        assertEquals("""{"type":"ready"}""", c.sockets[0].sent.last())
        assertEquals(UiState.Waiting(null), s.ui.value)
    }

    @Test fun joinedUncalibratedNeedsCalibrationThenReady() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", null)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        assertEquals(UiState.NeedsCalibration, s.ui.value)
        assertEquals(1, c.sockets[0].sent.size)
        s.calibrated(cal)
        assertEquals(ready, c.sockets[0].sent.last())
        assertEquals(UiState.Waiting(null), s.ui.value)
    }

    @Test fun pingAnsweredWithPong() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage("""{"type":"ping","id":7,"h0":100}""")
        assertEquals(encode(PhoneMsg.Pong(7.0, 100.0, currentTime.toDouble())), c.sockets[0].sent.last())
    }

    @Test fun dropReconnectsOnScheduleAndRejoins() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        c.sockets[0].listener.onClosed()
        assertTrue(s.ui.value is UiState.Reconnecting)
        // each attempt fails immediately; the 13th is left open
        var guard = 0
        while (c.sockets.size < 13 && guard++ < 100) {
            advanceTimeBy(500); runCurrent()
            val last = c.sockets.last()
            if (c.sockets.size in 2..12 && !last.closed) last.listener.onClosed()
        }
        // attempts at 1000, 2000, ... 10000 then every 3000
        assertEquals(listOf(0L, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 13000, 16000),
            c.connectTimes.take(13))
        val sock = c.sockets.last()
        sock.listener.onOpen()
        assertEquals(encode(PhoneMsg.Join(PROTOCOL_VERSION, "ABCD", "Ann", "cid-1")), sock.sent[0])
        sock.listener.onMessage(joined())
        assertEquals(ready, sock.sent.last())
        assertEquals(UiState.Waiting(null), s.ui.value)
    }

    @Test fun backoffMeasuredFromDropWhenAttemptsAreSlow() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        c.sockets[0].listener.onClosed()
        // each attempt fails 4000 ms after it was started
        var guard = 0
        while (c.sockets.size < 6 && guard++ < 1000) {
            advanceTimeBy(100); runCurrent()
            val i = c.sockets.size - 1
            if (i >= 1 && !c.sockets[i].closed && currentTime - c.connectTimes[i] >= 4000) c.sockets[i].listener.onClosed()
        }
        // drop at 0: 1 s gaps while since-drop < 10 s (fails at 5000, 10000), then 3 s gaps
        assertEquals(listOf(0L, 1000, 6000, 13000, 20000, 27000), c.connectTimes.take(6))
    }

    @Test fun fatalFullThenCloseNoRetry() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage("""{"type":"error","reason":"full"}""")
        c.sockets[0].listener.onClosed()
        assertEquals(UiState.Fatal(Said("full")), s.ui.value)
        advanceTimeBy(60_000); runCurrent()
        assertEquals(1, c.sockets.size)
    }

    @Test fun otherFatalTexts() = runTest {
        val cases = mapOf(
            """{"type":"error","reason":"noRoom"}""" to "noRoom",
            """{"type":"error","reason":"hostLeft"}""" to "hostLeft",
            """{"type":"error","reason":"outdated","v":4}""" to "oldApp",
            """{"type":"error","reason":"outdated","v":1}""" to "oldGame",
            """{"type":"error","reason":"outdated"}""" to "oldApp",
        )
        for ((json, text) in cases) {
            val (s, c) = make()
            s.join(target, "Ann", "cid-1", cal)
            c.sockets[0].listener.onOpen()
            c.sockets[0].listener.onMessage(json)
            assertEquals(json, UiState.Fatal(Said(text)), s.ui.value)
        }
    }

    @Test fun outdatedHostIsLaptopText() = runTest {
        // v < PROTOCOL_VERSION means the laptop is old; v >= means the app is old
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage("""{"type":"error","reason":"outdated","v":1}""")
        assertEquals(UiState.Fatal(Said("oldGame")), s.ui.value)
    }

    @Test fun badMessageIgnored() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage("""{"type":"error","reason":"badMessage"}""")
        assertEquals(UiState.Connecting, s.ui.value)
    }

    @Test fun pauseClosesWithoutReconnectResumeRejoins() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        s.pause()
        assertTrue(c.sockets[0].closed)
        c.sockets[0].listener.onClosed()
        advanceTimeBy(30_000); runCurrent()
        assertEquals(1, c.sockets.size)
        s.resume()
        assertEquals(2, c.sockets.size)
        c.sockets[1].listener.onOpen()
        assertEquals(encode(PhoneMsg.Join(PROTOCOL_VERSION, "ABCD", "Ann", "cid-1")), c.sockets[1].sent[0])
        c.sockets[1].listener.onMessage(joined())
        assertEquals(ready, c.sockets[1].sent.last())
    }

    @Test fun stateRouting() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        c.sockets[0].listener.onMessage(stateJson("paused"))
        assertTrue(s.ui.value is UiState.Match)
        c.sockets[0].listener.onMessage(stateJson("match"))
        assertTrue(s.ui.value is UiState.Match)
        c.sockets[0].listener.onMessage(stateJson("results"))
        assertTrue(s.ui.value is UiState.Results)
        c.sockets[0].listener.onMessage(stateJson("lobby"))
        assertTrue(s.ui.value is UiState.Waiting)
    }

    @Test fun hitsAreEmitted() = runTest {
        val (s, c) = make()
        val got = mutableListOf<ToPhone.Hit>()
        backgroundScope.launchCollect(s, got)
        runCurrent()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage("""{"type":"hit","quality":"perfect"}""")
        runCurrent()
        assertEquals(listOf(ToPhone.Hit("perfect")), got)
    }

    private val swing = PhoneMsg.Swing(1.0, 1.0, "fore", "flat")
    private val blade = PhoneMsg.Blade(1.0, listOf(1.0, 0.0, 0.0, 0.0), 5.0, listOf(0, 0, 0, 0, 0, 0))

    /** In a match, with a direct line that is open. */
    private fun TestScope.direct(clock: () -> Double = { currentTime.toDouble() }): Triple<PhoneSession, FakeSocket, FakeDirect> {
        val c = FakeConnector()
        val d = FakeDirect()
        val s = PhoneSession(c, clock, backgroundScope, null, d)
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        c.sockets[0].listener.onMessage(offer(7))
        d.lines[0].listener.onOpen()
        c.sockets[0].sent.clear()
        return Triple(s, c.sockets[0], d)
    }

    @Test fun anOfferIsAnsweredByTheServer() = runTest {
        val (_, ws, d) = direct()
        assertEquals("offer 7", d.lines[0].offer)
        d.lines[0].listener.onAnswer("mine")
        assertEquals(listOf(encode(PhoneMsg.Direct(7, "mine"))), ws.sent)
    }

    @Test fun whatCountsOnceGoesBothWaysWithOneNumber() = runTest {
        val (s, ws, d) = direct()
        s.send(swing)
        s.send(PhoneMsg.Skip)
        assertEquals(listOf(encode(swing, 1), encode(PhoneMsg.Skip, 2)), ws.sent)
        assertEquals(ws.sent, d.lines[0].sent)
        assertEquals("""{"type":"skip","n":2}""", ws.sent[1])
    }

    @Test fun whatStreamsGoesDirectlyWhileThePageIsHeardThere() = runTest {
        var now = 0.0
        val (s, ws, d) = direct { now }
        s.send(blade)
        assertEquals("nothing heard yet", listOf(1, 0), listOf(ws.sent.size, d.lines[0].sent.size))
        d.lines[0].listener.onMessage(DEAF_PING)
        s.send(blade)
        assertEquals("the page does not hear us there", 2, ws.sent.size)
        ws.sent.clear()
        d.lines[0].sent.clear()
        d.lines[0].listener.onMessage(PING)
        assertEquals("answered where it was asked", encode(PhoneMsg.Pong(5.0, 1.0, 0.0)), d.lines[0].sent.last())
        now = 1500.0
        s.send(blade)
        assertEquals(listOf(0, 2), listOf(ws.sent.size, d.lines[0].sent.size))
        now = 1501.0
        s.send(blade)
        s.send(swing)
        assertEquals("the page is silent: the stream goes by the server, a swing still both ways", listOf(2, 3), listOf(ws.sent.size, d.lines[0].sent.size))
        assertEquals(encode(swing, 5), d.lines[0].sent.last())
    }

    @Test fun whereAFingerOrAnArmWasLastIsNeverLost() = runTest {
        val (s, ws, d) = direct()
        d.lines[0].listener.onMessage(PING)
        d.lines[0].sent.clear()
        for (m in listOf(PhoneMsg.Arm(1.0), PhoneMsg.Arm(null), PhoneMsg.Slide(1.0, 0.0), PhoneMsg.Aim(0, 0))) s.send(m)
        assertEquals(4, ws.sent.size)
        assertEquals(ws.sent, d.lines[0].sent)
    }

    @Test fun aHitIsFeltOnce() = runTest {
        val (s, ws, d) = direct()
        val got = mutableListOf<ToPhone.Hit>()
        backgroundScope.launchCollect(s, got)
        runCurrent()
        val hit = { n: Int -> """{"type":"hit","quality":"good","n":$n}""" }
        d.lines[0].listener.onMessage(hit(1))
        ws.listener.onMessage(hit(1))
        ws.listener.onMessage(hit(2))
        d.lines[0].listener.onMessage(hit(2))
        repeat(2) { ws.listener.onMessage("""{"type":"hit","quality":"weak"}""") }
        runCurrent()
        assertEquals(listOf("good", "good", "weak", "weak"), got.map { it.quality })
    }

    @Test fun onlyHitsAndPingsAreTakenFromTheDirectLine() = runTest {
        val (s, _, d) = direct()
        val before = s.ui.value
        d.lines[0].listener.onMessage("""{"type":"error","reason":"hostLeft"}""")
        d.lines[0].listener.onMessage(stateJson("match"))
        d.lines[0].listener.onMessage("nonsense")
        d.lines[0].listener.onMessage(offer(9))
        assertEquals(before, s.ui.value)
        assertEquals(1, d.lines.size)
    }

    @Test fun aLineThatEndsLeavesTheServer() = runTest {
        val (s, ws, d) = direct()
        d.lines[0].listener.onMessage(PING)
        d.lines[0].listener.onClosed()
        s.send(blade)
        s.send(swing)
        assertEquals(listOf(encode(blade, 1), encode(swing, 2)), ws.sent)
        ws.listener.onMessage(offer(8))
        assertEquals("a new one, and the numbers go on", listOf(true, false), d.lines.map { it.closed })
        d.lines[0].listener.onOpen() // late, of the old one
        d.lines[0].listener.onAnswer("old")
        s.send(swing)
        assertEquals(encode(swing, 3), ws.sent.last())
        assertTrue(d.lines[1].sent.isEmpty())
    }

    @Test fun theDirectLineEndsWithTheOtherOne() = runTest {
        val (s, ws, d) = direct()
        ws.listener.onClosed()
        assertTrue(d.lines[0].closed)
        val (s2, _, d2) = direct()
        s2.pause()
        assertTrue(d2.lines[0].closed)
        val (s3, _, d3) = direct()
        s3.leave()
        assertTrue(d3.lines[0].closed)
        s.leave()
    }

    private fun relay(user: String) = """{"type":"relay","ip":"203.0.113.7","port":3479,"user":"$user","pass":"p"}"""

    @Test fun aLineIsAnsweredWithTheNewestPasswordForTheRelay() = runTest {
        val (s, ws, d) = direct()
        assertEquals(null, d.lines[0].relay)
        ws.listener.onMessage(relay("1:ABCD"))
        ws.listener.onMessage(relay("2:ABCD"))
        assertEquals("the line that is there goes on", 1, d.lines.size)
        ws.listener.onMessage(offer(8))
        assertEquals(ToPhone.Relay("203.0.113.7", 3479, "2:ABCD", "p"), d.lines[1].relay)
        d.lines[1].listener.onMessage(relay("3:ABCD"))
        ws.listener.onMessage(offer(9))
        assertEquals("only the server tells of it", "2:ABCD", d.lines[2].relay?.user)
        s.leave()
    }

    @Test fun aPasswordEndsWithTheRoom() = runTest {
        val c = FakeConnector()
        val d = FakeDirect()
        val s = PhoneSession(c, { 0.0 }, backgroundScope, null, d)
        for (i in 0..1) {
            s.join(target, "Ann", "cid-1", cal)
            c.sockets[i].listener.onOpen()
            c.sockets[i].listener.onMessage(joined())
            if (i == 0) c.sockets[i].listener.onMessage(relay("1:ABCD"))
            c.sockets[i].listener.onMessage(offer(i + 1))
        }
        assertEquals(listOf("1:ABCD", null), d.lines.map { it.relay?.user })
        s.leave()
    }

    @Test fun withoutAnOfferNothingHasANumber() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage(joined())
        c.sockets[0].listener.onMessage(offer(1)) // an app that cannot
        s.send(swing)
        assertEquals(encode(swing), c.sockets[0].sent.last())
    }

    @Test fun leaveReturnsToJoin() = runTest {
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        s.leave()
        assertEquals(UiState.Join(null), s.ui.value)
        assertTrue(c.sockets[0].closed)
    }
}

private fun kotlinx.coroutines.CoroutineScope.launchCollect(s: PhoneSession, into: MutableList<ToPhone.Hit>) {
    this.launch { s.hits.collect { into += it } }
}
