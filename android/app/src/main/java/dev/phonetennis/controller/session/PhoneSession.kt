package dev.phonetennis.controller.session

import dev.phonetennis.controller.join.JoinTarget
import dev.phonetennis.controller.motion.Calibration
import dev.phonetennis.controller.net.DirectConnector
import dev.phonetennis.controller.net.DirectHandle
import dev.phonetennis.controller.net.DirectListener
import dev.phonetennis.controller.net.WsConnector
import dev.phonetennis.controller.net.WsHandle
import dev.phonetennis.controller.net.WsListener
import dev.phonetennis.controller.net.reconnectDelayMs
import dev.phonetennis.controller.protocol.Device
import dev.phonetennis.controller.protocol.PROTOCOL_VERSION
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.protocol.decodeToPhone
import dev.phonetennis.controller.protocol.encode
import dev.phonetennis.controller.protocol.streams
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

/**
 * Phone-side session state machine. Thread-safe: socket callbacks (OkHttp threads) and UI calls
 * are serialized by one lock. Each socket gets a generation number so late callbacks from a
 * replaced or closed socket are ignored.
 *
 * A page may offer a direct line: over the same Wi-Fi, or by the relay of the public site. It is only ever a help: what counts once goes both ways, with a number by
 * which the page knows its copy, and what streams goes directly as long as the page says that it hears this phone there, otherwise by the server.
 *
 * Haptics: [hits] emits every host `Hit` (quality perfect/good/weak) for Task 8 to vibrate on.
 */
class PhoneSession(
    private val connector: WsConnector,
    private val clockMs: () -> Double,
    private val scope: CoroutineScope,
    private val device: Device? = null,
    private val directConnector: DirectConnector? = null,
) {
    private val lock = Any()
    private val _ui = MutableStateFlow<UiState>(UiState.Join(null))
    val ui: StateFlow<UiState> = _ui

    private val _hits = MutableSharedFlow<ToPhone.Hit>(extraBufferCapacity = 16)
    val hits: SharedFlow<ToPhone.Hit> = _hits

    private var target: JoinTarget? = null
    private var name = ""
    private var clientId = ""
    private var calibration: Calibration? = null

    private var socket: WsHandle? = null
    private var generation = 0
    private var open = false
    private var retryJob: Job? = null
    private var dropAtMs: Double? = null
    private var lastState: ToPhone.State? = null
    /** Drops since this join last got in; counts towards [UiState.Reconnecting.unreachable]. */
    private var failedTries = 0
    private var everJoined = false

    /** The newest password for the relay of the public site. */
    private var relay: ToPhone.Relay? = null
    private var direct: DirectHandle? = null
    /** As [generation], for the direct line. */
    private var directGeneration = 0
    private var directOpen = false
    /** When the page last said that it hears this phone there. */
    private var directHeardAt = Double.NEGATIVE_INFINITY
    /** The number of the last message; null until a line was offered: only then a message may come by two ways. */
    private var lastNumber: Int? = null
    /** The numbers of the last hits that were felt. */
    private val felt = ArrayDeque<Int>()

    fun join(target: JoinTarget, name: String, clientId: String, calibration: Calibration?) = synchronized(lock) {
        teardownLocked()
        this.target = target
        this.name = name
        this.clientId = clientId
        this.calibration = calibration
        lastState = null
        dropAtMs = null
        failedTries = 0
        everJoined = false
        _ui.value = UiState.Connecting
        connectLocked()
    }

    fun calibrated(c: Calibration) = synchronized(lock) {
        calibration = c
        if (open && socket != null) {
            sendLocked(PhoneMsg.Ready)
            if (_ui.value == UiState.NeedsCalibration) _ui.value = UiState.Waiting(lastState)
        }
    }

    fun send(m: PhoneMsg) = synchronized(lock) { sendLocked(m) }

    fun pickTeam(team: Int) = send(PhoneMsg.PickTeam(team))

    fun pause() = synchronized(lock) {
        if (target == null || _ui.value is UiState.Fatal) return@synchronized
        teardownLocked()
    }

    fun resume() = synchronized(lock) {
        if (target == null || _ui.value is UiState.Fatal || socket != null || retryJob != null) return@synchronized
        dropAtMs = null
        _ui.value = UiState.Connecting
        connectLocked()
    }

    fun leave() = synchronized(lock) {
        teardownLocked()
        target = null
        lastState = null
        _ui.value = UiState.Join(null)
    }

    private fun sendLocked(m: PhoneMsg): Boolean {
        if (!open) return false
        val n = lastNumber?.takeUnless { m is PhoneMsg.Join || m is PhoneMsg.Pong || m is PhoneMsg.Direct }?.plus(1)
        if (n != null) lastNumber = n
        val text = encode(m, n)
        if (n != null && directOpen) {
            val alive = clockMs() - directHeardAt <= DIRECT_ALIVE_MS
            if (alive || !m.streams) direct?.send(text)
            if (alive && m.streams) return true
        }
        return socket?.send(text) ?: false
    }

    /** One after the other: the page only offers a new line once it has given up the last. */
    private fun offeredLocked(offer: ToPhone.Direct) {
        val connector = directConnector ?: return
        closeDirectLocked()
        val gen = directGeneration
        if (lastNumber == null) lastNumber = 0
        direct = connector.answer(offer.sdp, relay, object : DirectListener {
            override fun onAnswer(sdp: String) = synchronized(lock) {
                if (gen == directGeneration) sendLocked(PhoneMsg.Direct(offer.id, sdp))
                Unit
            }
            override fun onOpen() = synchronized(lock) {
                if (gen == directGeneration) directOpen = true
            }
            override fun onMessage(text: String) = synchronized(lock) {
                if (gen != directGeneration) return@synchronized
                when (val m = decodeToPhone(text)) {
                    is ToPhone.Ping -> {
                        if (m.ok) directHeardAt = clockMs()
                        direct?.send(encode(PhoneMsg.Pong(m.id, m.h0, clockMs())))
                    }
                    is ToPhone.Hit -> hitLocked(m)
                    else -> Unit // all else only comes by the server
                }
                Unit
            }
            override fun onClosed() = synchronized(lock) {
                if (gen == directGeneration) closeDirectLocked()
            }
        })
    }

    private fun closeDirectLocked() {
        directGeneration++
        direct?.close(); direct = null
        directOpen = false
        directHeardAt = Double.NEGATIVE_INFINITY
    }

    private fun hitLocked(m: ToPhone.Hit) {
        if (m.n != null) {
            if (m.n in felt) return
            felt.addLast(m.n)
            if (felt.size > MAX_FELT) felt.removeFirst()
        }
        _hits.tryEmit(m)
    }

    private fun teardownLocked() {
        generation++
        retryJob?.cancel(); retryJob = null
        socket?.close(); socket = null
        open = false
        closeDirectLocked()
        relay = null
        lastNumber = null
        felt.clear()
    }

    private fun connectLocked() {
        val t = target ?: return
        retryJob = null
        generation++
        val gen = generation
        open = false
        val listener = object : WsListener {
            override fun onOpen() = synchronized(lock) {
                if (gen != generation) return@synchronized
                open = true
                sendLocked(PhoneMsg.Join(PROTOCOL_VERSION, t.room ?: "", name, clientId, device))
                Unit
            }
            override fun onMessage(text: String) = synchronized(lock) {
                if (gen == generation) handleLocked(text)
            }
            override fun onClosed() = synchronized(lock) {
                if (gen == generation) droppedLocked()
            }
        }
        try {
            socket = connector.connect(t.socketUrl, listener)
        } catch (_: IllegalArgumentException) { // an address no one can have
            fatalLocked("noSuchAddress")
        }
    }

    private fun droppedLocked() {
        teardownLocked()
        if (_ui.value is UiState.Fatal) return
        val t = target ?: return
        failedTries++
        val now = clockMs()
        val dropAt = dropAtMs ?: now.also { dropAtMs = it }
        val online = t.key != null
        _ui.value = UiState.Reconnecting(
            address = "${t.host}:${t.port}",
            // Online the address dies with the game, and nobody can say so any more.
            unreachable = (!everJoined && failedTries >= UNREACHABLE_AFTER) || (online && now - dropAt >= GONE_MS),
            online = online,
        )
        val wait = reconnectDelayMs((now - dropAt).toLong())
        retryJob = scope.launch {
            delay(wait)
            synchronized(lock) { if (retryJob != null) connectLocked() }
        }
    }

    private fun fatalLocked(key: String) {
        teardownLocked()
        _ui.value = UiState.Fatal(Said(key))
    }

    private fun handleLocked(raw: String) {
        when (val m = decodeToPhone(raw) ?: return) {
            is ToPhone.Ping -> sendLocked(PhoneMsg.Pong(m.id, m.h0, clockMs()))
            is ToPhone.Joined -> {
                dropAtMs = null
                failedTries = 0
                everJoined = true
                if (calibration != null) {
                    sendLocked(PhoneMsg.Ready)
                    _ui.value = UiState.Waiting(lastState)
                } else {
                    _ui.value = UiState.NeedsCalibration
                }
            }
            is ToPhone.Error -> when (m.reason) {
                "noRoom" -> fatalLocked("noRoom")
                "full" -> fatalLocked("full")
                "hostLeft" -> fatalLocked("hostLeft")
                "outdated" -> fatalLocked(if (m.v != null && m.v < PROTOCOL_VERSION) "oldGame" else "oldApp")
                else -> Unit // badMessage and unknown: ignored
            }
            is ToPhone.State -> {
                lastState = m
                val cur = _ui.value
                if (cur is UiState.NeedsCalibration || cur is UiState.Connecting || cur is UiState.Reconnecting) return
                _ui.value = when (m.screen) {
                    "match", "paused" -> UiState.Match(m)
                    "results" -> UiState.Results(m)
                    else -> UiState.Waiting(m)
                }
            }
            is ToPhone.Hit -> hitLocked(m)
            is ToPhone.Relay -> relay = m
            is ToPhone.Direct -> offeredLocked(m)
        }
    }

    private companion object {
        /** The page asks for a sign every 400 ms. */
        const val DIRECT_ALIVE_MS = 1500.0
        const val MAX_FELT = 64
    }
}
