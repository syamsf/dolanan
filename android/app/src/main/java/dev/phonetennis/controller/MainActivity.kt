package dev.phonetennis.controller

import android.content.Intent
import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import dev.phonetennis.controller.net.LowLatencyWifi
import dev.phonetennis.controller.protocol.PhoneMsg
import dev.phonetennis.controller.protocol.ToPhone
import dev.phonetennis.controller.session.UiState
import dev.phonetennis.controller.session.calibrationActive
import dev.phonetennis.controller.session.unreachableHint
import dev.phonetennis.controller.ui.CenteredMessage
import dev.phonetennis.controller.ui.FatalScreen
import dev.phonetennis.controller.ui.JoinScreen
import dev.phonetennis.controller.ui.LocalIndonesian
import dev.phonetennis.controller.ui.MatchScreen
import dev.phonetennis.controller.ui.ResultsScreen
import dev.phonetennis.controller.ui.SetupScreen
import dev.phonetennis.controller.ui.TennisTheme
import dev.phonetennis.controller.ui.WaitingScreen
import dev.phonetennis.controller.ui.told
import dev.phonetennis.controller.ui.word

class MainActivity : ComponentActivity() {
    private val vm: AppViewModel by viewModels()
    private val wifi by lazy { LowLatencyWifi(this) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) consumeLink(intent)
        lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                wifi.acquire()
                vm.onStart()
            }
            override fun onStop(owner: LifecycleOwner) {
                vm.onStop()
                wifi.release()
            }
        })
        setContent {
            val indonesian by vm.indonesian.collectAsState()
            TennisTheme { CompositionLocalProvider(LocalIndonesian provides indonesian) { Root() } }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        consumeLink(intent)
    }

    private fun consumeLink(i: Intent?) {
        if (i == null || i.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        if (i.action == Intent.ACTION_VIEW) vm.handleLink(i.dataString)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val volume = event.keyCode == KeyEvent.KEYCODE_VOLUME_UP || event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
        val first = event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0
        if (volume && (vm.aimSword(first) || vm.useItems(first))) return true
        return super.dispatchKeyEvent(event)
    }

    @Composable
    private fun Root() {
        if (!vm.hasGyroscope) {
            CenteredMessage(word("noGyroscope"))
            return
        }
        val ui by vm.ui.collectAsState()
        val recal by vm.recalibrating.collectAsState()
        val form by vm.form.collectAsState()
        var lastWaiting by remember { mutableStateOf<ToPhone.State?>(null) }
        var wasWaiting by remember { mutableStateOf(false) }

        val u = ui
        if (u is UiState.Waiting) { lastWaiting = u.state; wasWaiting = true }
        if (u is UiState.Join || u is UiState.Fatal) wasWaiting = false

        // Back leaves a join attempt that is not yet connected, instead of backgrounding a hung app.
        val notYetJoined = u is UiState.Connecting || (u is UiState.Reconnecting && (!wasWaiting || u.unreachable))
        BackHandler(enabled = notYetJoined) { vm.leave() }

        val keepOn = u is UiState.NeedsCalibration || u is UiState.Waiting || u is UiState.Match
        LaunchedEffect(keepOn) {
            if (keepOn) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        // A hand around the phone must not open the bars or go home.
        val held = (u as? UiState.Match)?.state?.let { it.sword != null || it.table != null } == true
        LaunchedEffect(held) {
            WindowCompat.getInsetsController(window, window.decorView).apply {
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                if (held) hide(WindowInsetsCompat.Type.systemBars()) else show(WindowInsetsCompat.Type.systemBars())
            }
        }

        when {
            calibrationActive(u, recal) -> SetupScreen(vm)
            u is UiState.Join -> JoinScreen(vm, u.error)
            u is UiState.Connecting -> CenteredMessage(word("connecting"), onCancel = vm::leave)
            u is UiState.Reconnecting ->
                if (wasWaiting && !u.unreachable) WaitingScreen(vm, lastWaiting, connected = false, name = form.name)
                else CenteredMessage(word("reconnecting"), detail = unreachableHint(u)?.told(LocalIndonesian.current), onCancel = vm::leave)
            u is UiState.Waiting -> WaitingScreen(vm, u.state, connected = true, name = form.name)
            u is UiState.Match -> MatchScreen(vm, u.state)
            u is UiState.Results -> ResultsScreen(u.state, onFelt = { vm.session.send(PhoneMsg.Felt(it)) })
            u is UiState.Fatal -> FatalScreen(u.said.told(LocalIndonesian.current), vm::leave)
        }
    }
}
