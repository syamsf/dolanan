package dev.phonetennis.controller.sensors

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import dev.phonetennis.controller.motion.BladePacker
import dev.phonetennis.controller.motion.Quat
import dev.phonetennis.controller.motion.SensorClock
import dev.phonetennis.controller.protocol.PhoneMsg

/** The phone as a sword: how it is turned, how fast it turns and how it is pushed, 200 times a second. The laptop does the rest. */
class BladeSensors(context: Context, private val send: (PhoneMsg) -> Unit) {
    private val manager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val gyro = manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
    private val turn = manager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)
    private val push = manager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)

    private var thread: HandlerThread? = null
    private var listener: SensorEventListener? = null

    /** What one start to stop needs, so that a late reading of the one before never gets into it. */
    private inner class Listener : SensorEventListener {
        private val packer = BladePacker()
        private var base: SensorClock.Base? = null
        private var rotation: FloatArray? = null
        private var pushed = FloatArray(3)

        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
        override fun onSensorChanged(e: SensorEvent) {
            when (e.sensor.type) {
                Sensor.TYPE_GAME_ROTATION_VECTOR -> rotation = e.values.copyOf(minOf(4, e.values.size))
                Sensor.TYPE_LINEAR_ACCELERATION -> pushed = e.values.copyOf(3)
                Sensor.TYPE_GYROSCOPE -> {
                    val r = rotation ?: return
                    val now = SystemClock.elapsedRealtimeNanos()
                    val b = base ?: SensorClock.chooseBase(e.timestamp, now).also { base = it }
                    val q = Quat.fromRotationVector(r[0].toDouble(), r[1].toDouble(), r[2].toDouble(), r.getOrNull(3)?.toDouble())
                    packer.push(SensorClock.eventMs(b, e.timestamp, now), e.values, pushed, q)?.let(send)
                }
            }
        }
    }

    @Synchronized
    fun start() {
        if (thread != null || gyro == null || turn == null) return
        val t = HandlerThread("blade").also { it.start() }
        thread = t
        val l = Listener().also { listener = it }
        val h = Handler(t.looper)
        for (s in listOfNotNull(turn, push, gyro)) manager.registerListener(l, s, PERIOD_US, h)
    }

    @Synchronized
    fun stop() {
        val t = thread ?: return
        manager.unregisterListener(listener)
        t.quitSafely()
        thread = null
        listener = null
    }

    private companion object {
        const val PERIOD_US = 5000
    }
}
