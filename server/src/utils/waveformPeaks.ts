/**
 * Downsample interleaved or planar PCM to WaveSurfer-style peak envelopes.
 * Matches client PEAKS_MAX_LENGTH / PEAKS_CHANNELS (1000 × 2).
 */

/*
 * Q: how did we derive this number?
 * A: Drawing resolution. The card is ~200 bars. 1000 is ~5x oversampled so it still looks fine if the container is wider. Not a law of audio.
 */
export const WAVEFORM_PEAKS_MAX_LENGTH = 1000;
/*
 * Stereo has 2 channels (stereo). It's what we use.
 */
export const WAVEFORM_PEAKS_CHANNELS = 2;
/*
 * Q: what units?
 * A: Hz (samples per second)
 */
export const WAVEFORM_DECODE_SAMPLE_RATE = 8000;

export type WaveformPeaks = {
    peaks: number[][];
    duration: number;
};

/**
 * Collapse one channel of PCM into at most `maxBucketCount` peak samples.
 *
 * `channel` is one mono stream of samples over time (e.g. ~1.2e6 floats for a
 * 150s track at 8 kHz). It is NOT "how many audio channels" — that is stereo=2.
 *
 * Algorithm (bucketed max-abs):
 * 1. Split the timeline into `bucketCount` equal-width windows.
 * 2. In each window, keep the sample with the largest |amplitude|.
 * 3. Round to 4 decimals so JSONB stays compact.
 *
 * Example: 8000 samples, maxBucketCount=4 → 4 buckets of ~2000 samples each →
 * [peak0, peak1, peak2, peak3].
 */
export function downsampleChannel(channel: Float32Array, maxBucketCount: number): number[] {
    if (!Number.isFinite(maxBucketCount) || maxBucketCount < 1) {
        throw new Error('maxBucketCount must be a finite number >= 1');
    }

    const sampleCount = channel.length;
    // Float32Array.length is always >= 0; empty input → no peaks.
    if (sampleCount === 0) return [];

    // Never invent more peaks than we have samples (short clips).
    const bucketCount = Math.min(Math.floor(maxBucketCount), sampleCount);
    const peaks: number[] = [];

    // How many input samples fall into each output bucket (may be fractional).
    // bucket j covers [floor(j * samplesPerBucket), ceil((j+1) * samplesPerBucket)).
    const samplesPerBucket = sampleCount / bucketCount;

    for (let bucketIndex = 0; bucketIndex < bucketCount; bucketIndex++) {
        const start = Math.floor(bucketIndex * samplesPerBucket);
        const end = Math.min(sampleCount, Math.ceil((bucketIndex + 1) * samplesPerBucket));

        // Keep signed value with largest magnitude (WaveSurfer-style envelope).
        let peakSample = 0;
        for (let i = start; i < end; i++) {
            const sample = channel[i];
            if (Math.abs(sample) > Math.abs(peakSample)) {
                peakSample = sample;
            }
        }
        peaks.push(Math.round(peakSample * 10000) / 10000);
    }
    return peaks;
}

/**
 * Build stereo peak arrays + duration from interleaved f32 PCM.
 *
 * Interleaved layout (stereo): [L0, R0, L1, R1, L2, R2, ...].
 * We de-interleave into planar channels, then downsample each with
 * {@link downsampleChannel}. Mono input is duplicated to two identical channels
 * so WaveSurfer always gets `number[2][]`.
 *
 * `duration` = frameCount / sampleRate (seconds). WaveSurfer needs it when
 * redrawing from peaks alone (no MP3).
 */
export function peaksFromInterleavedF32(
    interleaved: Float32Array,
    channels: number,
    sampleRate: number,
    maxBucketCount: number = WAVEFORM_PEAKS_MAX_LENGTH,
): WaveformPeaks {
    if (!Number.isFinite(channels) || channels < 1) {
        throw new Error('channels must be a finite number >= 1');
    }
    if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
        throw new Error('sampleRate must be a finite number > 0');
    }
    // Fail fast before de-interleave; downsampleChannel also validates.
    if (!Number.isFinite(maxBucketCount) || maxBucketCount < 1) {
        throw new Error('maxBucketCount must be a finite number >= 1');
    }

    // One "frame" = one time step: L and R (or just M) at the same instant.
    const frameCount = Math.floor(interleaved.length / channels);
    const planar: Float32Array[] = [];

    for (let channelIndex = 0; channelIndex < Math.min(channels, WAVEFORM_PEAKS_CHANNELS); channelIndex++) {
        const channelSamples = new Float32Array(frameCount);
        for (let frame = 0; frame < frameCount; frame++) {
            // interleaved[frame * channels + channelIndex] is that channel at this time.
            channelSamples[frame] = interleaved[frame * channels + channelIndex];
        }
        planar.push(channelSamples);
    }

    // WaveSurfer store path expects 2 channels; duplicate mono if needed.
    // Result: planar = [monoSamples, monoSamples] (same array twice), not [planar].
    if (planar.length === 1) {
        planar.push(planar[0]);
    }

    const duration = frameCount / sampleRate;
    return {
        // Process 1 (above): interleaved PCM → planar channels (full sample streams).
        // Process 2 (here): each planar channel → ~1000 peaks via downsampleChannel.
        peaks: planar.map((channelSamples) => downsampleChannel(channelSamples, maxBucketCount)),
        duration,
    };
}
