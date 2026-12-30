package dev.phonetennis.controller.net

import android.content.Context
import android.util.Log
import dev.phonetennis.controller.protocol.ToPhone
import livekit.org.webrtc.DataChannel
import livekit.org.webrtc.IceCandidate
import livekit.org.webrtc.MediaConstraints
import livekit.org.webrtc.MediaStream
import livekit.org.webrtc.PeerConnection
import livekit.org.webrtc.PeerConnectionFactory
import livekit.org.webrtc.SdpObserver
import livekit.org.webrtc.SessionDescription
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * WebRTC, for its data channel only. Everything that is asked of it is done on a thread of its own: some of its calls wait for its
 * threads, and those may just be waiting for the lock of whoever asks (PhoneSession). Where it does not work the line is closed at once.
 */
class RtcDirect(context: Context) : DirectConnector {
    private val app = context.applicationContext
    private val worker = Executors.newSingleThreadScheduledExecutor { Thread(it, "direct").apply { isDaemon = true } }
    /** Made for the first offer: nobody else needs it. */
    private val factory: PeerConnectionFactory by lazy {
        PeerConnectionFactory.initialize(PeerConnectionFactory.InitializationOptions.builder(app).createInitializationOptions())
        PeerConnectionFactory.builder()
            .setOptions(PeerConnectionFactory.Options().apply { networkIgnoreMask = VPN or LOOPBACK })
            .createPeerConnectionFactory()
    }

    override fun answer(offer: String, relay: ToPhone.Relay?, listener: DirectListener): DirectHandle {
        val line = Line(relay, listener)
        worker.execute {
            try {
                line.begin(offer)
            } catch (e: Throwable) { // also a library that is not there for this phone
                Log.w(LOG_TAG, "no direct line: $e")
                line.over()
            }
        }
        return line
    }

    private inner class Line(private val relay: ToPhone.Relay?, private val listener: DirectListener) : DirectHandle, PeerConnection.Observer, DataChannel.Observer {
        // Both are set and let go of on the worker only.
        private var pc: PeerConnection? = null
        @Volatile private var channel: DataChannel? = null
        private var gone = false
        private val told = AtomicBoolean()
        private val answered = AtomicBoolean()
        /** So long has been looked that whatever is there has to do; on the worker only. */
        private var late = false

        fun begin(offer: String) {
            if (gone) return
            val servers = listOfNotNull(relay?.let {
                PeerConnection.IceServer.builder("turn:${it.ip}:${it.port}?transport=udp").setUsername(it.user).setPassword(it.pass).createIceServer()
            })
            val config = PeerConnection.RTCConfiguration(servers).apply {
                sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
                tcpCandidatePolicy = PeerConnection.TcpCandidatePolicy.DISABLED
                continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY // the first look may be over before Android has told of any network
            }
            val pc = factory.createPeerConnection(config, this) ?: return over()
            this.pc = pc
            pc.setRemoteDescription(Then {
                pc.createAnswer(Then { mine -> pc.setLocalDescription(Then {
                    inAWhile(GATHER_MS) { late = true; tell() }
                    inAWhile(GIVE_UP_MS) { if (!answered.get()) over() } // on mobile data without a relay: there is no way
                }, mine) }, MediaConstraints())
            }, SessionDescription(SessionDescription.Type.OFFER, withoutStrangers(offer, relay?.ip)))
        }

        fun over() {
            if (told.compareAndSet(false, true)) listener.onClosed()
        }

        override fun send(text: String) = later {
            channel?.takeIf { it.state() == DataChannel.State.OPEN }?.send(DataChannel.Buffer(ByteBuffer.wrap(text.toByteArray()), false))
        }

        override fun close() {
            told.set(true)
            later {
                gone = true
                channel?.run { unregisterObserver(); dispose() }
                channel = null
                pc?.dispose()
                pc = null
            }
        }

        private fun later(what: () -> Unit) = worker.execute { try { what() } catch (e: Exception) { Log.w(LOG_TAG, "direct line: $e") } }

        // ---- the connection ----

        override fun onIceCandidate(c: IceCandidate) = later { if (late) tell() else if (isFull(mine(), relay?.ip)) inAWhile(SETTLE_MS) { tell() } } // all of them go with the answer

        /** What there is to say by now; null for nothing, or when it was closed meanwhile. On the worker. */
        private fun mine(): String? = pc?.localDescription?.description?.let { homeOnly(it, relay?.ip) }

        /** The answer, once, with whatever there is by now. */
        private fun tell() {
            val sdp = mine() ?: return
            if (answered.compareAndSet(false, true)) listener.onAnswer(sdp)
        }

        private fun inAWhile(ms: Long, what: () -> Unit) {
            worker.schedule({ try { what() } catch (e: Exception) { Log.w(LOG_TAG, "direct line: $e") } }, ms, TimeUnit.MILLISECONDS)
        }

        override fun onDataChannel(c: DataChannel) {
            channel = c
            c.registerObserver(this)
            if (c.state() == DataChannel.State.OPEN) listener.onOpen()
        }

        override fun onConnectionChange(state: PeerConnection.PeerConnectionState) {
            if (state == PeerConnection.PeerConnectionState.FAILED) over()
        }

        override fun onSignalingChange(state: PeerConnection.SignalingState) = Unit
        override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) = Unit
        override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
        override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) = Unit // it never says that it is done
        override fun onIceCandidatesRemoved(c: Array<out IceCandidate>) = Unit
        override fun onAddStream(s: MediaStream) = Unit
        override fun onRemoveStream(s: MediaStream) = Unit
        override fun onRenegotiationNeeded() = Unit

        // ---- the channel ----

        override fun onStateChange() {
            when (channel?.state()) {
                DataChannel.State.OPEN -> listener.onOpen()
                DataChannel.State.CLOSED -> over()
                else -> Unit
            }
        }

        override fun onMessage(b: DataChannel.Buffer) {
            if (b.binary) return
            val bytes = ByteArray(b.data.remaining()).also { b.data.get(it) }
            listener.onMessage(String(bytes, Charsets.UTF_8))
        }

        override fun onBufferedAmountChange(before: Long) = Unit

        /** The next step, unless the line was closed meanwhile: then there is nothing left to ask. */
        private inner class Then(private val next: (SessionDescription) -> Unit) : SdpObserver {
            override fun onCreateSuccess(sdp: SessionDescription) = later { if (!gone) next(sdp) }
            override fun onSetSuccess() = later { if (!gone) next(NONE) }
            override fun onCreateFailure(why: String?) = over()
            override fun onSetFailure(why: String?) = over()
        }
    }

    private companion object {
        const val LOG_TAG = "PhoneTennis"
        /** A relay that does not answer is asked for much longer; the page waits 8 s in all, and the way over the same Wi-Fi is known at once. */
        const val GATHER_MS = 2000L
        const val GIVE_UP_MS = 6000L
        /** Android tells of one network after the other: mobile data, which has such addresses too, may come before the Wi-Fi. */
        const val SETTLE_MS = 300L
        /** PeerConnectionFactory.Options has these as ADAPTER_TYPE_..., but not for everyone to see. */
        const val VPN = 1 shl 3
        const val LOOPBACK = 1 shl 4
        val NONE = SessionDescription(SessionDescription.Type.ANSWER, "")
    }
}
