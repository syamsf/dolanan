package dev.phonetennis.controller.sensors

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.Log
import dev.phonetennis.controller.motion.MotionSample
import dev.phonetennis.controller.motion.SensorClock
import dev.phonetennis.controller.motion.sampleFromAndroid

/** Pairs the latest gravity reading with each gyroscope event and delivers samples on a sensor thread. */
class SensorSource(context: Context, private val onSample: (MotionSample) -> Unit) {
    private val manager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val gyro: Sensor? = manager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
    private val gravitySensor: Sensor? =
        manager.getDefaultSensor(Sensor.TYPE_GRAVITY) ?: manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

    private val rotationSensor: Sensor? = manager.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR)

    val hasGyroscope: Boolean get() = gyro != null
    /** Whether samples say how the phone is turned. */
    val hasRotation: Boolean get() = gyro != null && rotationSensor != null

    private var thread: HandlerThread? = null
    private var gravity: FloatArray? = null
    private var rotation: FloatArray? = null
    private var base: SensorClock.Base? = null

    private val listener = object : SensorEventListener {
        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
        override fun onSensorChanged(event: SensorEvent) {
            when (event.sensor.type) {
                Sensor.TYPE_GYROSCOPE -> {
                    val g = gravity ?: return
                    val arrival = SystemClock.elapsedRealtimeNanos()
                    val b = base ?: SensorClock.chooseBase(event.timestamp, arrival).also { base = it }
                    onSample(
                        sampleFromAndroid(SensorClock.eventMs(b, event.timestamp, arrival), event.values, g, rotation),
                    )
                }
                Sensor.TYPE_GAME_ROTATION_VECTOR -> rotation = event.values.copyOf(minOf(4, event.values.size))
                Sensor.TYPE_GRAVITY, Sensor.TYPE_ACCELEROMETER -> gravity = event.values.copyOf(3)
            }
        }
    }

    @Synchronized
    fun start() {
        if (thread != null || gyro == null) return
        val t = HandlerThread("sensors").also { it.start() }
        thread = t
        base = null
        gravity = null
        rotation = null
        val h = Handler(t.looper)
        manager.registerListener(listener, gyro, SAMPLING_PERIOD_US, h)
        gravitySensor?.let { manager.registerListener(listener, it, SAMPLING_PERIOD_US, h) }
        rotationSensor?.let { manager.registerListener(listener, it, SAMPLING_PERIOD_US, h) }
        Log.d(
            "PhoneTennis",
            "sensors on: gyro=${gyro.name} maxRange=${"%.0f".format(java.util.Locale.ROOT, Math.toDegrees(gyro.maximumRange.toDouble()))}dps " +
                "rotation=${rotationSensor?.name ?: "none"}",
        )
    }

    private companion object {
        /** 200 Hz. Explicit so debuggable builds on Android 12+ (which cap at 200 Hz without a permission) don't throw. */
        const val SAMPLING_PERIOD_US = 5000
    }

    @Synchronized
    fun stop() {
        val t = thread ?: return
        manager.unregisterListener(listener)
        t.quitSafely()
        thread = null
    }
}
