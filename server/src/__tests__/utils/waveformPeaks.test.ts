import { describe, test, expect } from 'vitest';
import {
    WAVEFORM_PEAKS_MAX_LENGTH,
    WaveformPeaks,
    downsampleChannel,
    peaksFromInterleavedF32,
} from '@/utils/waveformPeaks.js';

describe('downsampleChannel', () => {
    test('keeps signed max-magnitude sample per bucket (|channel| > maxBucketCount)', () => {
        // buckets: [0.1, 0.9] and [-0.2, -1] → 0.9 and -1 (sign preserved)
        const channelSamples: Float32Array<ArrayBuffer> = new Float32Array([0.1, 0.9, -0.2, -1]);
        expect(downsampleChannel(channelSamples, 2)).toEqual([0.9, -1]);
    });

    test('returns one peak per sample when maxBucketCount >= |channel|', () => {
        const channelSamples: Float32Array<ArrayBuffer> = new Float32Array([0.1, -0.5, 0.3]);
        expect(downsampleChannel(channelSamples, 3)).toEqual([0.1, -0.5, 0.3]);
        expect(downsampleChannel(channelSamples, 100)).toEqual([0.1, -0.5, 0.3]);
    });

    test('handles odd sample counts', () => {
        // 5 samples, 2 buckets → sizes floor/ceil split; peaks are max-|amp| in each window
        const channelSamples: Float32Array<ArrayBuffer> = new Float32Array([0.1, 0.8, -0.2, -0.9, 0.4]);
        const peaks = downsampleChannel(channelSamples, 2);
        expect(peaks).toHaveLength(2);
        expect(peaks[0]).toBe(0.8);
        expect(peaks[1]).toBe(-0.9);
    });

    test('returns [] for an empty channel', () => {
        expect(downsampleChannel(new Float32Array(0), 10)).toEqual([]);
    });

    test('large channel collapses to at most maxBucketCount peaks', () => {
        const sampleCount = 100_000;
        const channelSamples: Float32Array<ArrayBuffer> = new Float32Array(sampleCount);
        for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex++) {
            channelSamples[sampleIndex] = (sampleIndex % 17) / 17;
        }
        const maxBucketCount = 1_000;
        const peaks: number[] = downsampleChannel(channelSamples, maxBucketCount);
        expect(peaks).toHaveLength(maxBucketCount); // because maxBucketCount < sampleCount
        for (const peak of peaks) {
            expect(Number.isFinite(peak)).toBe(true);
            expect(Math.abs(peak)).toBeLessThanOrEqual(1);
        }
    });

    test('rejects non-positive or non-finite maxBucketCount', () => {
        const channelSamples: Float32Array<ArrayBuffer> = new Float32Array([0.1]);
        expect(() => downsampleChannel(channelSamples, 0)).toThrow(/maxBucketCount/);
        expect(() => downsampleChannel(channelSamples, -1)).toThrow(/maxBucketCount/);
        expect(() => downsampleChannel(channelSamples, Number.NaN)).toThrow(/maxBucketCount/);
        expect(() => downsampleChannel(channelSamples, Number.POSITIVE_INFINITY)).toThrow(/maxBucketCount/);
        expect(() => downsampleChannel(channelSamples, Number.NEGATIVE_INFINITY)).toThrow(/maxBucketCount/);
    });

    test('floors fractional maxBucketCount (2.9 -> 2 buckets)', () => {
        const channelSamples: Float32Array<ArrayBuffer> = new Float32Array([0.1, 0.9, -0.2, -1]);
        expect(downsampleChannel(channelSamples, 2.9)).toEqual([0.9, -1]); // 2.9 -> 2 (gets rounded down/floored)
    });

    test('throws when channel is not indexable', () => {
        expect(() => downsampleChannel(null as unknown as Float32Array, 2)).toThrow();
        expect(() => downsampleChannel(undefined as unknown as Float32Array, 2)).toThrow();
    });
});

describe('peaksFromInterleavedF32', () => {
    test('splits stereo, preserves channels, reports duration', () => {
        // frames: (0.5, -0.5), (0.25, -0.25); sampleRate=2 -> duration=1s
        const interleavedSamples: Float32Array<ArrayBuffer> = new Float32Array([0.5, -0.5, 0.25, -0.25]);
        const numOfChannels = 2; // stereo
        const sampleRate = 2; // Hz
        const maxBucketCount = 2;
        const result: WaveformPeaks = peaksFromInterleavedF32(interleavedSamples, numOfChannels, sampleRate, maxBucketCount);
        expect(result.duration).toBe(1);
        expect(result.peaks).toHaveLength(2);
        expect(result.peaks[0]).toEqual([0.5, 0.25]);
        expect(result.peaks[1]).toEqual([-0.5, -0.25]);
    });

    test('duplicates mono into two identical peak channels', () => {
        const interleavedSamples = new Float32Array([0.2, -0.8, 0.4]);
        const numOfChannels = 1; // mono
        const sampleRate = 3; // Hz
        const maxBucketCount = 3;
        const result: WaveformPeaks = peaksFromInterleavedF32(interleavedSamples, numOfChannels, sampleRate, maxBucketCount);
        expect(result.duration).toBe(1);
        expect(result.peaks).toHaveLength(2);
        expect(result.peaks[0]).toEqual(result.peaks[1]); // peaks = [mono, mono]
        expect(result.peaks[0]).toEqual([0.2, -0.8, 0.4]);
    });

    test('uses WAVEFORM_PEAKS_MAX_LENGTH by default', () => {
        const frames = 5000;
        const interleavedSamples: Float32Array<ArrayBuffer> = new Float32Array(frames * 2);
        const numOfChannels = 2; // mono
        const sampleRate = 8000; // Hz
        const result: WaveformPeaks = peaksFromInterleavedF32(interleavedSamples, numOfChannels, sampleRate);
        expect(result.peaks[0]).toHaveLength(WAVEFORM_PEAKS_MAX_LENGTH);
        expect(result.peaks[1]).toHaveLength(WAVEFORM_PEAKS_MAX_LENGTH);
        expect(result.duration).toBeCloseTo(frames / 8000);
    });

    test('truncates odd interleaved length via floor(frameCount)', () => {
        // 5 samples / 2 channels -> 2 frames; last sample ignored
        const interleavedSamples = new Float32Array([0.1, -0.1, 0.9, -0.9, 0.5]);
        const numOfChannels = 2; // mono
        const sampleRate = 2; // Hz
        const maxBucketCount = 2;
        const result = peaksFromInterleavedF32(interleavedSamples, numOfChannels, sampleRate, maxBucketCount);
        expect(result.duration).toBe(1);
        expect(result.peaks[0]).toEqual([0.1, 0.9]);
        expect(result.peaks[1]).toEqual([-0.1, -0.9]);
    });

    test('rejects invalid channels', () => {
        const interleavedSamples = new Float32Array([0.5, -0.5]);
        expect(() => peaksFromInterleavedF32(interleavedSamples, 0, 2, 2)).toThrow(/channels/);
        expect(() => peaksFromInterleavedF32(interleavedSamples, -1, 2, 2)).toThrow(/channels/);
        expect(() => peaksFromInterleavedF32(interleavedSamples, Number.NaN, 2, 2)).toThrow(/channels/);
    });

    test('rejects invalid sampleRate', () => {
        const interleavedSamples = new Float32Array([0.5, -0.5]);
        expect(() => peaksFromInterleavedF32(interleavedSamples, 2, 0, 2)).toThrow(/sampleRate/);
        expect(() => peaksFromInterleavedF32(interleavedSamples, 2, -8, 2)).toThrow(/sampleRate/);
        expect(() => peaksFromInterleavedF32(interleavedSamples, 2, Number.NaN, 2)).toThrow(/sampleRate/);
    });

    test('rejects invalid maxBucketCount before de-interleave', () => {
        const interleavedSamples = new Float32Array([0.5, -0.5]);
        expect(() => peaksFromInterleavedF32(interleavedSamples, 2, 2, 0)).toThrow(/maxBucketCount/);
        expect(() => peaksFromInterleavedF32(interleavedSamples, 2, 2, -3)).toThrow(/maxBucketCount/);
        expect(() => peaksFromInterleavedF32(interleavedSamples, 2, 2, Number.NaN)).toThrow(/maxBucketCount/);
    });
});
