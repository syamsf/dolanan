package dev.phonetennis.controller

import android.app.Application
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.phonetennis.controller.haptics.Haptics
import dev.phonetennis.controller.join.JoinTarget
import dev.phonetennis.controller.join.MAX_NAME_LENGTH
import dev.phonetennis.controller.join.normalizeRoom
import dev.phonetennis.controller.join.parseAddress
import dev.phonetennis.controller.join.parseJoinLink
import dev.phonetennis.controller.motion.Calibration
import dev.phonetennis.controller.motion.Calibrator
import dev.phonetennis.controller.motion.ForehandWindow
import dev.phonetennis.controller.motion.MotionPipeline
import dev.phonetennis.controller.motion.MotionSample
import dev.phonetennis.controller.motion.RaiseDetector
import dev.phonetennis.controller.motion.ThrowDetector
import dev.phonetennis.controller.motion.ThrowEvent
import dev.phonetennis.controller.motion.steadyUpright
import dev.phonetennis.controller.net.OkHttpConnector
import dev.phonetennis.controller.net.RtcDirect
import dev.phonetennis.controller.prefs.Prefs
import dev.phonetennis.controller.protocol.Device
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.scan.Scanner
import dev.phonetennis.controller.sensors.BladeSensors
import dev.phonetennis.controller.sensors.SensorSource
import dev.phonetennis.controller.session.BowString
import dev.phonetennis.controller.session.DropHold
import dev.phonetennis.controller.session.HoldButton
import dev.phonetennis.controller.session.LEAST_PULL
import dev.phonetennis.controller.session.PadButtons
import dev.phonetennis.controller.session.PadSender
import dev.phonetennis.controller.session.PhoneSession
import dev.phonetennis.controller.session.PromptTracker
import dev.phonetennis.controller.session.Said
import dev.phonetennis.controller.session.StripSender
import dev.phonetennis.controller.session.calibrationActive
import dev.phonetennis.controller.session.UiState
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

data class JoinForm(
    val address: String = "",
    val room: String = "",
    val name: String = "",
    /** From the link of a game over the internet; it belongs to [address]. */
    val key: String? = null,
)

/** Calibration progress shown on the Setup screen. */
/** Setup's stage: the hold, then settling into the grip (`armed` false), then the forehand. */
data class SetupProgress(val holding: Boolean = true, val hint: Boolean = false, val armed: Boolean = false)

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val prefs = Prefs(app)
    private val haptics = Haptics(app)

    val session = PhoneSession(
        OkHttpConnector(),
        { SystemClock.elapsedRealtimeNanos() / 1e6 },
        viewModelScope,
        Device(
            model = "${Build.MANUFACTURER} ${Build.MODEL}",
            android = Build.VERSION.RELEASE,
            app = app.packageManager.getPackageInfo(app.packageName, 0).versionName ?: "unknown",
        ),
        RtcDirect(app),
    )
    val ui: StateFlow<UiState> = session.ui

    /** Held straight up with a full meter: the great shot. Only used on the sensor thread. */
    private val raise = RaiseDetector()

    /** The match screen's drop-shot button. */
    val dropHold = DropHold { SystemClock.elapsedRealtimeNanos() / 1e6 }

    /** The button held to throw. */
    val throwHold = HoldButton()
    /** Used on the sensor thread only. */
    private val throws = ThrowDetector()

    /** The bow's string on the screen. */
    val bowString = BowString(
        onTick = { haptics.tick(it, BowString.TICKS) },
        onLoose = { pull ->
            session.send(PhoneMsg.Loose(SystemClock.elapsedRealtimeNanos() / 1e6, pull))
            if (pull >= LEAST_PULL) haptics.loosed(pull)
        },
    )
    /** When the string was last told about, ms; used on the sensor thread only. */
    private var drawnAt = 0.0

    /** At the table: where the finger is on the strip. */
    val strip = StripSender { t, x -> session.send(PhoneMsg.Slide(t, x)) }

    /** In a game of quick moves: the thumb on the pad. What it still has to say when the pad has gone is said, too. */
    val pad: PadSender = PadSender(::tellPad) { t, x, y -> session.send(PhoneMsg.Pad(t, x, y)) }
    /** ... and the buttons beside it. */
    val padButtons = PadButtons(haptics::press) { session.send(PhoneMsg.Choose(it)) }
    private var padTells: Job? = null

    private val _indonesian = MutableStateFlow(prefs.indonesian)
    val indonesian: StateFlow<Boolean> = _indonesian
    private val _touchOnly = MutableStateFlow(prefs.touchOnly)
    val touchOnly: StateFlow<Boolean> = _touchOnly

    private val sensors = SensorSource(app, ::onSample)
    /** While the phone is a sword, or moves something at a table, in place of [sensors]; and while it steers a ball. */
    private val blade = BladeSensors(app) { session.send(it) }
    val hasGyroscope: Boolean = sensors.hasGyroscope
    /** Whether it can tell how it is turned, to aim a bow or be a sword. */
    val canAim: Boolean = sensors.hasRotation

    private val _form = MutableStateFlow(
        JoinForm(address = prefs.lastAddress, name = prefs.name),
    )
    val form: StateFlow<JoinForm> = _form

    private val _leftHanded = MutableStateFlow(prefs.leftHanded)
    val leftHanded: StateFlow<Boolean> = _leftHanded
    @Volatile private var leftHandedNow = prefs.leftHanded

    private val _localError = MutableStateFlow<Said?>(null)
    val localError: StateFlow<Said?> = _localError

    private val _focusName = MutableStateFlow(0)
    /** Increments when a deep link arrived without a saved name, so the name field takes focus. */
    val focusName: StateFlow<Int> = _focusName

    private val _recalibrating = MutableStateFlow(false)
    val recalibrating: StateFlow<Boolean> = _recalibrating

    private val _setup = MutableStateFlow(SetupProgress())
    val setup: StateFlow<SetupProgress> = _setup

    @Volatile private var pipeline: MotionPipeline? = prefs.calibration?.let(::newPipeline)
    @Volatile private var setupRun: SetupRun? = null
    @Volatile private var foreground = true
    private val prompts = PromptTracker()
    private val pipelineLock = Any()
    private var sensorsOn = false

    init {
        viewModelScope.launch {
            session.ui.collect { u ->
                if (u !is UiState.Waiting && _recalibrating.value) _recalibrating.value = false
                // Rearm on every prompt change the sensor thread may not see (paused, dropped, results).
                if (u !is UiState.Match) rearm(false)
                refreshSensors()
            }
        }
        viewModelScope.launch { _recalibrating.collect { refreshSensors() } }
        viewModelScope.launch { _touchOnly.collect { refreshSensors() } }
        viewModelScope.launch { session.hits.collect { haptics.hit(it.quality, it.kind) } }
    }

    private fun newPipeline(c: Calibration, anchoredAt: Double? = null) =
        MotionPipeline(c, { leftHandedNow }, anchoredAt).also { p -> p.onDebug = { Log.d(LOG_TAG, it) } }

    // ---- form ----

    fun setAddress(v: String) { _form.value = _form.value.copy(address = v, key = null); _localError.value = null }
    fun setRoom(v: String) { _form.value = _form.value.copy(room = v.uppercase().take(4)); _localError.value = null }
    fun setName(v: String) { _form.value = _form.value.copy(name = v.take(MAX_NAME_LENGTH)); _localError.value = null }

    fun setLeftHanded(v: Boolean) {
        leftHandedNow = v
        _leftHanded.value = v
        prefs.leftHanded = v
    }

    fun setIndonesian(v: Boolean) {
        _indonesian.value = v
        prefs.indonesian = v
    }

    fun setTouchOnly(v: Boolean) {
        _touchOnly.value = v
        prefs.touchOnly = v
    }

    fun join() {
        val f = _form.value
        val addr = parseAddress(f.address) ?: return fail("badAddress")
        val room = normalizeRoom(f.room) ?: return fail("badRoom")
        val name = f.name.trim().take(MAX_NAME_LENGTH)
        if (name.isEmpty()) return fail("noName")
        _localError.value = null
        prefs.name = name
        if (f.key == null) prefs.lastAddress = "${addr.first}:${addr.second}" // one over the internet is new each time
        pad.joined()
        session.join(JoinTarget(addr.first, addr.second, room, f.key), name, prefs.clientId, prefs.calibration)
    }

    private fun fail(key: String) { _localError.value = Said(key) }

    fun scan(context: android.content.Context) {
        Scanner.scan(
            context,
            onResult = { raw ->
                val t = parseJoinLink(raw)
                if (t == null) fail("notOurs") else fillAndJoin(t)
            },
            onUnavailable = { fail("noScanner") },
        )
    }

    fun handleLink(link: String?) {
        link ?: return
        val t = parseJoinLink(link)
        if (t == null) return fail("notOurs")
        if (t.key == null) return fillAndJoin(t)
        // Any website can make such a link, to any server: it is the player who presses Join.
        session.leave()
        fill(t)
        if (_form.value.name.isBlank()) _focusName.value += 1
    }

    private fun fill(t: JoinTarget) {
        _localError.value = null
        _form.value = _form.value.copy(address = "${t.host}:${t.port}", room = t.room ?: "", key = t.key)
    }

    private fun fillAndJoin(t: JoinTarget) {
        fill(t)
        if (_form.value.name.isNotBlank() && t.room != null) join() else _focusName.value += 1
    }

    fun leave() {
        _recalibrating.value = false
        session.leave()
    }

    // ---- lifecycle ----

    fun onStop() {
        foreground = false
        session.pause()
        refreshSensors()
    }

    fun onStart() {
        foreground = true
        session.resume()
        refreshSensors()
    }

    // ---- calibration ----

    fun recalibrate() { _recalibrating.value = true }

    fun startOver() {
        setupRun = SetupRun(Calibrator())
        _setup.value = SetupProgress()
    }

    @Synchronized
    private fun refreshSensors() {
        val u = session.ui.value
        val calibrating = calibrationActive(u, _recalibrating.value)
        if (calibrating && setupRun == null) startOver()
        if (!calibrating) setupRun = null
        val sword = if (calibrating) null else (u as? UiState.Match)?.state?.sword
        val table = if (calibrating) null else (u as? UiState.Match)?.state?.table
        val moves = table?.`do` == "move" && !_touchOnly.value
        val steers = !calibrating && (u as? UiState.Match)?.state?.lane == "steer"
        if (foreground && (sword == "fight" || moves || steers)) blade.start() else blade.stop()
        val active = foreground && sword == null && table == null && (calibrating || u is UiState.Waiting || u is UiState.Match)
        if (active && !sensorsOn) prompts.restart()
        sensorsOn = active
        if (active) sensors.start() else sensors.stop()
    }

    // ---- samples (sensor thread) ----

    private class SetupRun(val calibrator: Calibrator) {
        var t0 = Double.NaN
        var holdDone = Double.NaN
        val forehand = ForehandWindow(calibrator)
        var armedAt = Double.NaN
    }

    private fun onSample(s: MotionSample) {
        setupRun?.let { return setupStep(it, s) }
        val u = session.ui.value
        (u as? UiState.Match)?.state?.let {
            if (it.bow != null) return bowStep(s)
            if (it.lane != null) return throwStep(it, s)
        }
        val prompt = (u as? UiState.Match)?.state?.prompt
        val serving = prompt == "serve"
        val out = synchronized(pipelineLock) {
            val p = pipeline ?: return
            if (prompts.shouldRearm(serving)) p.onPromptChanged(false)
            if (u is UiState.Waiting) {
                p.observe(s)
                return
            }
            if (u !is UiState.Match) return
            p.push(s, prompt, (u as? UiState.Match)?.state?.debug == true)
        }
        val items = (u as? UiState.Match)?.state?.items
        if (raise.update(s, items != null && items.full && !items.great)) {
            session.send(PhoneMsg.Choose("power"))
            haptics.ready()
        }
        val dropShown = (u as? UiState.Match)?.state?.drop == true
        for (m in out) {
            session.send(if (m is PhoneMsg.Swing && dropShown && dropHold.heldNear(m.t)) m.copy(drop = true) else m)
            if (m is PhoneMsg.ServeReady) haptics.toss()
        }
    }

    /** A sport of throwing: there are no swings, only the throw while the button is held. */
    private fun throwStep(state: ToPhone.State, s: MotionSample) {
        val turn = state.lane == "throw" && state.screen == "match"
        // The page has the phone buzz once it knows.
        if (raise.update(s, turn && !throwHold.down && state.items?.full == true && !state.items.great)) session.send(PhoneMsg.Choose("power"))
        val held = turn && throwHold.down
        for (e in throws.push(s, held, trace = state.debug)) when (e) {
            is ThrowEvent.Arm -> session.send(PhoneMsg.Arm(e.swing))
            is ThrowEvent.Thrown -> {
                haptics.thrown()
                session.send(PhoneMsg.Throw(e.t, e.dps, e.twist, e.dir))
                Log.d(LOG_TAG, "throw dps=${e.dps.toInt()} twist=${e.twist.toInt()} dir=${e.dir?.toInt() ?: "none"}")
            }
            is ThrowEvent.Trace -> session.send(PhoneMsg.ThrowTrace(e.t, listOf(e.q.w, e.q.x, e.q.y, e.q.z), e.step, e.g))
        }
    }

    /** A sport with a bow: while a finger holds the string, how far it is back and how the phone is turned. The laptop does the rest. */
    private fun bowStep(s: MotionSample) {
        val pull = bowString.pull ?: return
        val q = s.rot ?: return
        if (s.t - drawnAt < DRAW_EVERY_MS) return
        drawnAt = s.t
        session.send(PhoneMsg.Draw(s.t, pull, listOf(q.w, q.x, q.y, q.z)))
    }

    /** A volume button: the phone points at the TV now. False when it is no sword, and the button is for the volume. */
    fun aimSword(first: Boolean): Boolean {
        if ((session.ui.value as? UiState.Match)?.state?.sword != "fight") return false
        if (first) {
            session.send(PhoneMsg.ServeReady(SystemClock.elapsedRealtimeNanos() / 1e6))
            haptics.toss()
        }
        return true
    }

    /** The next hit uses the items, or not after all: the button on the screen, or a volume button. False when there is nothing to use. */
    fun useItems(first: Boolean): Boolean {
        val items = (session.ui.value as? UiState.Match)?.state?.items ?: return false
        if (first && items.held.isNotEmpty()) {
            session.send(PhoneMsg.Choose("use"))
            haptics.toss()
        }
        return true
    }

    private fun tellPad() {
        if (padTells?.isActive == true) return
        padTells = viewModelScope.launch {
            while (pad.busy) {
                pad.tick(SystemClock.elapsedRealtimeNanos() / 1e6)
                delay(PAD_LOOK_MS)
            }
        }
    }

    private fun rearm(prompt: Boolean) {
        synchronized(pipelineLock) {
            if (prompts.shouldRearm(prompt)) pipeline?.onPromptChanged(false)
        }
    }

    private fun setupStep(run: SetupRun, s: MotionSample) {
        if (run.holdDone.isNaN()) {
            // The hold only counts once the phone is still with the screen upright (facing the TV),
            // not from the tap on Recalibrate, when it is usually flat in the hand.
            if (!steadyUpright(s)) {
                run.t0 = Double.NaN
                run.calibrator.clearNeutral()
                return
            }
            if (run.t0.isNaN()) run.t0 = s.t
            run.calibrator.pushNeutral(s)
            if (s.t - run.t0 < HOLD_MS) return
            run.holdDone = s.t
            haptics.ready()
            _setup.value = SetupProgress(holding = false)
            return
        }
        val wasArmed = run.forehand.armed
        if (run.forehand.push(s)) {
            finishSetup(run, run.calibrator.result()!!, s.t)
            return
        }
        if (!wasArmed && run.forehand.armed) {
            run.armedAt = s.t
            haptics.ready() // second buzz: now swing
            _setup.value = SetupProgress(holding = false, armed = true)
        } else if (run.forehand.armed && !run.forehand.swingSeen && s.t - run.armedAt >= HINT_AFTER_MS && !_setup.value.hint) {
            _setup.value = SetupProgress(holding = false, hint = true, armed = true)
        }
    }

    private fun finishSetup(run: SetupRun, c: Calibration, lastSampleT: Double) {
        if (setupRun !== run) return
        setupRun = null
        prefs.calibration = c
        synchronized(pipelineLock) { pipeline = newPipeline(c, lastSampleT) }
        prompts.restart()
        session.calibrated(c)
        _recalibrating.value = false
    }

    override fun onCleared() {
        sensors.stop()
        blade.stop()
        session.leave()
    }

    private companion object {
        const val HOLD_MS = 1000.0
        /** `adb logcat -s PhoneTennis` shows swings, aim and forward changes. */
        const val LOG_TAG = "PhoneTennis"
        const val HINT_AFTER_MS = 5000.0
        /** About 65 a second: as smooth as the screen, and light on the Wi-Fi. */
        const val DRAW_EVERY_MS = 14.0
        /** How often it is looked whether there is something to tell of the pad. */
        const val PAD_LOOK_MS = 4L
    }
}
