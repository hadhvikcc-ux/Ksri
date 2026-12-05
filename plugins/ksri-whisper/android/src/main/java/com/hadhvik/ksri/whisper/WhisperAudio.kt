package com.hadhvik.ksri.whisper

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Audio front-end for Whisper, pure Kotlin — no native code.
 *
 * Two jobs:
 *  1. Decode the app's voice notes to 16 kHz mono PCM. MediaRecorder
 *     records webm/opus, so webm is decoded with the platform
 *     MediaExtractor + MediaCodec (Opus is supported since API 21,
 *     no NDK); plain WAV (e.g. a test file) is parsed directly.
 *     Anything else is resampled to 16 kHz by linear interpolation.
 *  2. Turn 16 kHz PCM into Whisper's log-mel input: 80 mel bins,
 *     3000 frames (30 s, right-padded with silence), exactly the
 *     front-end the model was trained on (Hugging Face
 *     WhisperFeatureExtractor: n_fft 400, hop 160, reflect-pad
 *     n_fft/2, periodic Hann window, Slaney mel scale + Slaney
 *     area normalisation, log10 floored 8 below the peak, then
 *     (x + 4) / 4).
 *
 * One deliberate deviation from the training code: the STFT uses a
 * 512-point FFT (the 400-sample window is zero-padded) instead of a
 * 400-point DFT — the next power of two, which is what
 *     transformers.js does ("the FFT input buffer may be larger than
 *     the analysis frame, typically the next power of two"). The mel
 *     filter bank is therefore built for 257 bins instead of 201;
 *     the filters are defined by frequency in Hz, so the mel
 *     energies are the same up to sampling of the triangles.
 */
object WhisperAudio {

    const val SAMPLE_RATE = 16000
    const val N_MELS = 80
    const val N_FFT = 400
    const val HOP = 160
    const val MAX_FRAMES = 3000
    const val N_SAMPLES = 480000 // 30 s at 16 kHz

    /** Decode raw audio bytes (webm/opus or WAV) to 16 kHz mono PCM. */
    fun decodeToPcm16k(bytes: ByteArray, cacheDir: File): FloatArray {
        val pcm = if (isWav(bytes)) decodeWav(bytes) else decodeWithMediaCodec(bytes, cacheDir)
        return resampleTo16k(pcm.samples, pcm.sampleRate)
    }

    /** Decode already-PCM int16 little-endian samples to 16 kHz mono. */
    fun pcm16BytesToFloat(bytes: ByteArray, sampleRate: Int): FloatArray {
        val shorts = ShortArray(bytes.size / 2)
        ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shorts)
        val floats = FloatArray(shorts.size) { shorts[it] / 32768f }
        return resampleTo16k(floats, sampleRate)
    }

    private data class Decoded(val samples: FloatArray, val sampleRate: Int)

    private fun isWav(bytes: ByteArray): Boolean {
        return bytes.size >= 12 && bytes[0] == 'R'.code.toByte() && bytes[1] == 'I'.code.toByte() &&
            bytes[2] == 'F'.code.toByte() && bytes[3] == 'F'.code.toByte()
    }

    /** Minimal WAV reader: 16-bit PCM, any channel count, any rate. */
    private fun decodeWav(bytes: ByteArray): Decoded {
        val buf = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        var sampleRate = 16000
        var channels = 1
        var bits = 16
        var dataStart = -1
        var dataLen = 0
        var pos = 12
        while (pos + 8 <= bytes.size) {
            val id = String(bytes, pos, 4, Charsets.US_ASCII)
            val size = buf.getInt(pos + 4)
            if (id == "fmt ") {
                val audioFormat = buf.getShort(pos + 8).toInt()
                if (audioFormat != 1) throw IllegalArgumentException("Only PCM WAV is supported.")
                channels = buf.getShort(pos + 10).toInt()
                sampleRate = buf.getInt(pos + 12)
                bits = buf.getShort(pos + 22).toInt()
                if (bits != 16) throw IllegalArgumentException("Only 16-bit WAV is supported.")
            } else if (id == "data") {
                dataStart = pos + 8
                dataLen = size
                break
            }
            pos += 8 + size
        }
        if (dataStart < 0) throw IllegalArgumentException("No data chunk in WAV.")
        val frames = dataLen / 2 / channels
        val out = FloatArray(frames)
        for (i in 0 until frames) {
            var sum = 0f
            for (c in 0 until channels) {
                sum += buf.getShort(dataStart + (i * channels + c) * 2) / 32768f
            }
            out[i] = sum / channels
        }
        return Decoded(out, sampleRate)
    }

    /**
     * Decode webm/opus (or mp4/aac — whatever MediaExtractor finds)
     * with the platform decoder. The bytes go through a temp file:
     * MediaExtractor takes a path, not a byte array.
     */
    private fun decodeWithMediaCodec(bytes: ByteArray, cacheDir: File): Decoded {
        val tmp = File.createTempFile("ksri-whisper-", ".webm", cacheDir)
        try {
            tmp.writeBytes(bytes)
            val extractor = MediaExtractor()
            extractor.setDataSource(tmp.absolutePath)
            var trackIndex = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("audio/")) {
                    trackIndex = i
                    format = f
                    break
                }
            }
            if (trackIndex < 0 || format == null) {
                throw IllegalArgumentException("No audio track found in the recording.")
            }
            val sampleRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            val channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            val mime = format.getString(MediaFormat.KEY_MIME)!!
            extractor.selectTrack(trackIndex)
            val codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()
            val pcm = ArrayList<Short>()
            val info = MediaCodec.BufferInfo()
            var sawInputEos = false
            var sawOutputEos = false
            var guard = 0
            while (!sawOutputEos && guard++ < 10000) {
                if (!sawInputEos) {
                    val inIndex = codec.dequeueInputBuffer(10_000)
                    if (inIndex >= 0) {
                        val inBuf = codec.getInputBuffer(inIndex)!!
                        val read = extractor.readSampleData(inBuf, 0)
                        if (read < 0) {
                            codec.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            sawInputEos = true
                        } else {
                            codec.queueInputBuffer(inIndex, 0, read, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                    }
                }
                val outIndex = codec.dequeueOutputBuffer(info, 10_000)
                when {
                    outIndex >= 0 -> {
                        val outBuf = codec.getOutputBuffer(outIndex)!!
                        val chunk = ByteArray(info.size)
                        outBuf.get(chunk)
                        val shorts = ShortArray(chunk.size / 2)
                        ByteBuffer.wrap(chunk).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(shorts)
                        for (s in shorts) pcm.add(s)
                        codec.releaseOutputBuffer(outIndex, false)
                        if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) sawOutputEos = true
                    }
                    outIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> { /* ignore */ }
                    outIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> { if (sawInputEos) sawOutputEos = true }
                }
            }
            codec.stop()
            codec.release()
            extractor.release()
            if (pcm.isEmpty()) throw IllegalArgumentException("The recording decoded to no audio.")
            val frames = pcm.size / channels
            val out = FloatArray(frames)
            for (i in 0 until frames) {
                var sum = 0f
                for (c in 0 until channels) sum += pcm[i * channels + c] / 32768f
                out[i] = sum / channels
            }
            return Decoded(out, sampleRate)
        } finally {
            tmp.delete()
        }
    }

    /** Linear-interpolation resample to 16 kHz mono (no-op at 16 kHz). */
    fun resampleTo16k(samples: FloatArray, sampleRate: Int): FloatArray {
        if (sampleRate == SAMPLE_RATE) return samples
        if (samples.isEmpty() || sampleRate <= 0) return FloatArray(0)
        val ratio = sampleRate.toDouble() / SAMPLE_RATE
        val outLen = (samples.size / ratio).toInt()
        val out = FloatArray(outLen)
        for (i in 0 until outLen) {
            val pos = i * ratio
            val idx = pos.toInt()
            val frac = (pos - idx).toFloat()
            val a = samples[idx]
            val b = if (idx + 1 < samples.size) samples[idx + 1] else a
            out[i] = a + (b - a) * frac
        }
        return out
    }

    /**
     * Whisper log-mel: [80 x 3000] row-major (mel-major), float32.
     * Short clips are right-padded with silence to 30 s, long ones
     * are truncated — the encoder always sees exactly 3000 frames.
     */
    fun logMel(pcm16k: FloatArray): FloatArray {
        val padded = FloatArray(N_SAMPLES)
        System.arraycopy(pcm16k, 0, padded, 0, minOf(pcm16k.size, N_SAMPLES))
        // Reflect-pad n_fft/2 on both sides (Whisper centres frames).
        val pad = N_FFT / 2
        val signal = FloatArray(N_SAMPLES + 2 * pad)
        System.arraycopy(padded, 0, signal, pad, N_SAMPLES)
        for (i in 0 until pad) {
            signal[pad - 1 - i] = padded[i + 1]
            signal[pad + N_SAMPLES + i] = padded[N_SAMPLES - 2 - i]
        }
        val window = hannPeriodic(N_FFT)
        val fftSize = 512
        val nBins = fftSize / 2 + 1
        val melBank = melFilterBank(nBins, N_MELS, 0.0, 8000.0, SAMPLE_RATE)
        val out = FloatArray(N_MELS * MAX_FRAMES)
        val re = DoubleArray(fftSize)
        val im = DoubleArray(fftSize)
        var frameMax = Float.NEGATIVE_INFINITY
        for (frame in 0 until MAX_FRAMES) {
            val start = frame * HOP
            for (i in 0 until N_FFT) {
                re[i] = (signal[start + i] * window[i]).toDouble()
                im[i] = 0.0
            }
            for (i in N_FFT until fftSize) {
                re[i] = 0.0
                im[i] = 0.0
            }
            fft(re, im)
            for (m in 0 until N_MELS) {
                var energy = 0.0
                val bank = melBank[m]
                for (b in 0 until nBins) {
                    val w = bank[b]
                    if (w == 0.0) continue
                    val mag2 = re[b] * re[b] + im[b] * im[b]
                    energy += w * mag2
                }
                val logVal = log10(max(energy, 1e-10))
                out[m * MAX_FRAMES + frame] = logVal.toFloat()
                if (logVal > frameMax) frameMax = logVal.toFloat()
            }
        }
        // Whisper normalisation: floor 8 below the peak, then (x+4)/4.
        for (i in out.indices) {
            val floored = max(out[i], frameMax - 8f)
            out[i] = (floored + 4f) / 4f
        }
        return out
    }

    /** Periodic Hann window: 0.5 * (1 - cos(2πn/N)). NOT symmetric. */
    private fun hannPeriodic(n: Int): FloatArray {
        return FloatArray(n) { i -> (0.5 * (1.0 - cos(2.0 * PI * i / n))).toFloat() }
    }

    /** In-place iterative radix-2 FFT (power-of-two length). */
    private fun fft(re: DoubleArray, im: DoubleArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j xor bit
            if (i < j) {
                val tr = re[i]; re[i] = re[j]; re[j] = tr
                val ti = im[i]; im[i] = im[j]; im[j] = ti
            }
        }
        var len = 2
        while (len <= n) {
            val ang = -2.0 * PI / len
            val wr = cos(ang)
            val wi = sin(ang)
            var i = 0
            while (i < n) {
                var curR = 1.0
                var curI = 0.0
                for (k in 0 until len / 2) {
                    val ur = re[i + k]
                    val ui = im[i + k]
                    val vr = re[i + k + len / 2] * curR - im[i + k + len / 2] * curI
                    val vi = re[i + k + len / 2] * curI + im[i + k + len / 2] * curR
                    re[i + k] = ur + vr
                    im[i + k] = ui + vi
                    re[i + k + len / 2] = ur - vr
                    im[i + k + len / 2] = ui - vi
                    val nextR = curR * wr - curI * wi
                    curI = curR * wi + curI * wr
                    curR = nextR
                }
                i += len
            }
            len = len shl 1
        }
    }

    /**
     * Slaney mel filter bank, [nMels][nBins] (mel-major).
     * Slaney scale: linear (3f/200) below 1 kHz, logarithmic above;
     * triangular filters, area-normalised by 2 / (f[k+2] - f[k]).
     * Matches librosa / HF Whisper (norm="slaney", mel_scale="slaney").
     */
    fun melFilterBank(nBins: Int, nMels: Int, fMin: Double, fMax: Double, sampleRate: Int): Array<DoubleArray> {
        fun hzToMel(f: Double): Double =
            if (f < 1000.0) 3.0 * f / 200.0 else 15.0 + 27.0 * ln(f / 1000.0) / ln(6.4)

        fun melToHz(m: Double): Double =
            if (m < 15.0) 200.0 * m / 3.0 else 1000.0 * Math.exp((m - 15.0) * ln(6.4) / 27.0)

        val fftFreqs = DoubleArray(nBins) { it * sampleRate.toDouble() / (2.0 * (nBins - 1)) }
        val melMin = hzToMel(fMin)
        val melMax = hzToMel(fMax)
        val melPoints = DoubleArray(nMels + 2) { melMin + (melMax - melMin) * it / (nMels + 1) }
        val freqPoints = DoubleArray(nMels + 2) { melToHz(melPoints[it]) }
        val bank = Array(nMels) { DoubleArray(nBins) }
        for (m in 0 until nMels) {
            val left = freqPoints[m]
            val center = freqPoints[m + 1]
            val right = freqPoints[m + 2]
            for (b in 0 until nBins) {
                val f = fftFreqs[b]
                val w = when {
                    f <= left || f >= right -> 0.0
                    f <= center -> (f - left) / (center - left)
                    else -> (right - f) / (right - center)
                }
                bank[m][b] = w
            }
            // Slaney area normalisation.
            val enorm = 2.0 / (right - left)
            for (b in 0 until nBins) bank[m][b] *= enorm
        }
        return bank
    }
}
