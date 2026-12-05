package app.tavliscore.ui

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.concurrent.thread
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random

/**
 * Dice rattling on a wooden board, synthesised like the website's version (no
 * sound files): each die bounces several times, quicker and quieter each time;
 * each bounce is a burst of filtered noise plus a short woody knock.
 */
object DiceSound {
    private const val RATE = 44_100

    fun play(dice: Int) {
        thread(name = "dice-sound", isDaemon = true) {
            val pcm = render(dice)
            val track = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(pcm.size * 2)
                .build()
            try {
                track.write(pcm, 0, pcm.size)
                track.play()
                Thread.sleep(pcm.size * 1000L / RATE + 50)
            } finally {
                track.release()
            }
        }
    }

    private fun render(dice: Int): ShortArray {
        val buf = FloatArray((RATE * 1.0).toInt())
        repeat(dice) {
            var t = Random.nextDouble(0.0, 0.05)
            var gap = Random.nextDouble(0.07, 0.11)
            var level = Random.nextDouble(0.7, 1.0)
            repeat(Random.nextInt(5, 9)) {
                hit(buf, (t * RATE).toInt(), level.toFloat())
                t += gap
                gap *= Random.nextDouble(0.62, 0.8)
                level *= Random.nextDouble(0.6, 0.78)
            }
        }
        return ShortArray(buf.size) { i -> (buf[i].coerceIn(-1f, 1f) * 0.55f * Short.MAX_VALUE).toInt().toShort() }
    }

    private fun hit(buf: FloatArray, start: Int, level: Float) {
        val decay = Random.nextDouble(0.025, 0.045)
        val center = Random.nextDouble(1800.0, 4200.0)
        val knockFrom = Random.nextDouble(550.0, 1100.0)
        val knockTo = Random.nextDouble(250.0, 400.0)
        // Simple resonant band-pass for the clatter.
        val w = 2 * PI * center / RATE
        val r = 0.92
        var y1 = 0.0; var y2 = 0.0
        var phase = 0.0
        val len = (0.06 * RATE).toInt()
        for (i in 0 until len) {
            val idx = start + i
            if (idx >= buf.size) break
            val sec = i.toDouble() / RATE
            val noise = Random.nextDouble(-1.0, 1.0)
            val y = noise * (1 - r) + 2 * r * kotlin.math.cos(w) * y1 - r * r * y2
            y2 = y1; y1 = y
            val clatter = y * 6 * exp(-sec / decay * 4.6)
            val freq = knockFrom * Math.pow(knockTo / knockFrom, minOf(1.0, sec / 0.03))
            phase += 2 * PI * freq / RATE
            val knock = 0.6 * sin(phase) * exp(-sec / 0.035 * 4.6)
            buf[idx] += (level * (clatter + knock)).toFloat()
        }
    }
}
