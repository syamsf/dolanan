package dev.phonetennis.controller.session

import dev.phonetennis.controller.join.JoinTarget
import dev.phonetennis.controller.motion.Calibration
import dev.phonetennis.controller.motion.Vec3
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
        assertEquals(UiState.Fatal("This game already has 4 players"), s.ui.value)
        advanceTimeBy(60_000); runCurrent()
        assertEquals(1, c.sockets.size)
    }

    @Test fun otherFatalTexts() = runTest {
        val cases = mapOf(
            """{"type":"error","reason":"noRoom"}""" to "Room not found — check the code on the big screen",
            """{"type":"error","reason":"hostLeft"}""" to "Game closed on the big screen",
            """{"type":"error","reason":"outdated","v":4}""" to "Update the app — ask the host for the latest APK",
            """{"type":"error","reason":"outdated","v":1}""" to "Update the laptop game",
            """{"type":"error","reason":"outdated"}""" to "Update the app — ask the host for the latest APK",
        )
        for ((json, text) in cases) {
            val (s, c) = make()
            s.join(target, "Ann", "cid-1", cal)
            c.sockets[0].listener.onOpen()
            c.sockets[0].listener.onMessage(json)
            assertEquals(json, UiState.Fatal(text), s.ui.value)
        }
    }

    @Test fun outdatedHostIsLaptopText() = runTest {
        // v < PROTOCOL_VERSION means the laptop is old; v >= means the app is old
        val (s, c) = make()
        s.join(target, "Ann", "cid-1", cal)
        c.sockets[0].listener.onOpen()
        c.sockets[0].listener.onMessage("""{"type":"error","reason":"outdated","v":1}""")
        assertEquals(UiState.Fatal("Update the laptop game"), s.ui.value)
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
