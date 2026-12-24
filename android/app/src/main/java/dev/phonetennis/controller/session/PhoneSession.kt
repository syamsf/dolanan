package dev.phonetennis.controller.session

import dev.phonetennis.controller.join.JoinTarget
import dev.phonetennis.controller.motion.Calibration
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
 * Haptics: [hits] emits every host `Hit` (quality perfect/good/weak) for Task 8 to vibrate on.
 */
class PhoneSession(
    private val connector: WsConnector,
    private val clockMs: () -> Double,
    private val scope: CoroutineScope,
    private val device: Device? = null,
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

    private fun sendLocked(m: PhoneMsg): Boolean = if (open) socket?.send(encode(m)) ?: false else false

    private fun teardownLocked() {
        generation++
        retryJob?.cancel(); retryJob = null
        socket?.close(); socket = null
        open = false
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
            fatalLocked("That address doesn't work")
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

    private fun fatalLocked(text: String) {
        teardownLocked()
        _ui.value = UiState.Fatal(text)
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
                "noRoom" -> fatalLocked("Room not found — check the code on the big screen")
                "full" -> fatalLocked("This game already has 4 players")
                "hostLeft" -> fatalLocked("Game closed on the big screen")
                "outdated" -> fatalLocked(
                    if (m.v != null && m.v < PROTOCOL_VERSION) "Update the laptop game"
                    else "Update the app — ask the host for the latest APK",
                )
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
            is ToPhone.Hit -> _hits.tryEmit(m)
        }
    }
}
