import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type WaveSurfer from 'wavesurfer.js';
import { createWaveSurfer } from '@/components/Waveform/loader';
import type { Beat } from '@/types/Beat';
import type { CachedWaveform } from '@/context/WaveformContext';

/**
 * Result handed to `onSettled` after WaveSurfer finishes drawing, or after a
 * load that cannot draw at all.
 */
export type WaveformLoadResult = {
    /** True when the waveform drew. False only when there were no peaks and the MP3 fallback failed. */
    isAudioAvailable: boolean;
    /** Track length in seconds. */
    duration: number;
    /** Playhead in seconds: global `<audio>` time if this beat is playing, otherwise the saved resume point. */
    time: number;
};

/** Peak buckets per channel. Matches the server downsample in `waveformPeaks.ts`. */
const PEAKS_MAX_LENGTH = 1000;
/** Stereo. The store waveforms are two-channel. */
const PEAKS_CHANNELS = 2;

/**
 * Peaks-only load: skip the preview MP3. Do not use a dummy WAV — its duration
 * (~1 sample) wins over decoded peak duration and breaks seek/sync.
 * `channelData` makes WaveSurfer skip Fetcher; empty url skips setSrc.
 */
const DRAW_ONLY_URL = '';

/**
 * Inputs for creating one WaveSurfer instance for one beat card.
 */
type InitParams = {
    /** When false, skip creating WaveSurfer. True for a mounted/visible row, or if this beat is in the player. */
    isVisible: boolean;
    /** DOM node WaveSurfer draws into. */
    wrapperRef: RefObject<HTMLDivElement | null>;
    /** Catalog beat, including optional API peaks and duration. */
    beat: Beat;
    /** True when this card's beat is the one loaded in the global player. */
    isCurrentBeatInPlayer: boolean;
    /** Global player element. Used only to read `currentTime` when this beat is playing. */
    audio: HTMLAudioElement | null;
    /** Peaks-cache lookup. A hit marks the entry most-recently-used. */
    getWaveform: (id: string) => CachedWaveform | undefined;
    /** UUID → last playhead in seconds. */
    positions: Record<string, number>;
    /** Store peaks + duration for this beat. */
    cacheWaveform: (id: string, entry: CachedWaveform) => void;
    /** Called once the draw succeeds or the fallback load fails. */
    onSettled: (result: WaveformLoadResult) => void;
    /** Compact vs regular layout; height is reapplied when this changes. */
    containerSize?: 'compact' | 'regular';
};

/**
 * Convert API peaks on a beat into cache/WaveSurfer form.
 *
 * JSON peaks arrive as `number[][]`. WaveSurfer and the cache want
 * `Float32Array[]`. Returns `undefined` when peaks or duration are missing or
 * unusable, so the caller can fall back to loading the MP3.
 *
 * @param beat - Catalog beat from `/api/beats?peaks=true`
 * @returns Cached drawing data, or `undefined` if this beat cannot be drawn from peaks
 */
function peaksFromBeat(beat: Beat): CachedWaveform | undefined {
    if (!beat.peaks || beat.peaks.length === 0 || !beat.duration || beat.duration <= 0) {
        return undefined;
    }
    return {
        peaks: beat.peaks.map((ch) => Float32Array.from(ch)),
        duration: beat.duration,
    };
}

/**
 * Create WaveSurfer when the row should load, draw from peaks when possible,
 * and restore the playhead.
 *
 * Happy path: API or cache peaks + empty URL, so drawing does not download the
 * preview MP3. Fallback: `ws.load(beat.audio)`, then export peaks, cache them,
 * and reload from those peaks so the decoded PCM can be dropped.
 *
 * WaveSurfer is muted. Playback stays on the global player bar.
 *
 * @returns Ref to the live WaveSurfer instance, or `null` before create / after destroy
 */
export function useWaveSurferInit({
    isVisible, wrapperRef, beat, isCurrentBeatInPlayer, audio,
    getWaveform, positions, cacheWaveform, onSettled, containerSize,
}: InitParams): RefObject<WaveSurfer | null> {
    const wsRef: RefObject<WaveSurfer | null> = useRef<WaveSurfer | null>(null);

    useEffect(() => {
        if (!isVisible || wsRef.current) return;

        const wrapperEl: HTMLDivElement | null = wrapperRef.current;
        if (!wrapperEl) return;

        const ws: WaveSurfer = createWaveSurfer(wrapperEl);
        wsRef.current = ws;
        ws.setMuted?.(true);

        /**
         * WaveSurfer load/decode failure.
         * AbortError is expected when React Strict Mode tears down a load.
         * If peaks already drew, ignore later media-less click/seek errors.
         */
        const handleError: (error: unknown) => void = (error: unknown) => {
            if (error instanceof Error && error.name === 'AbortError') {
                return;
            }
            console.warn('[Waveform] WaveSurfer load error', {
                beatId: beat.id,
                audioUrl: beat.audio,
                error,
            });
            // Peaks already drew the waveform. Click/seek on a media-less instance
            // can emit error; do not replace a working draw with "MP3 not found".
            if (hasPeaks) return;
            onSettled({ isAudioAvailable: false, duration: 0, time: 0 });
        };

        const fromApi: CachedWaveform | undefined = peaksFromBeat(beat);
        if (fromApi && !getWaveform(beat.id)) {
            cacheWaveform(beat.id, fromApi);
        }
        const cached: CachedWaveform | undefined = getWaveform(beat.id) ?? fromApi;
        let hasPeaks: boolean = cached !== undefined;

        /**
         * WaveSurfer finished drawing. Report duration/playhead to the card,
         * then, if this was an MP3 fallback, export peaks and redraw from them.
         */
        const handleReady = () => {
            const duration: number =
                cached?.duration
                || (fromApi?.duration ?? 0)
                || ws.getDuration();

            const savedTime: number = positions[beat.id] ?? 0;
            const startTime: number = isCurrentBeatInPlayer && audio ? Math.min(audio.currentTime, duration) : savedTime;

            onSettled({ isAudioAvailable: true, duration, time: startTime });
            ws.seekTo(duration > 0 ? startTime / duration : 0);

            if (hasPeaks || duration <= 0) return;

            let peaks: Float32Array[];
            try {
                peaks = ws
                    .exportPeaks({ channels: PEAKS_CHANNELS, maxLength: PEAKS_MAX_LENGTH })
                    .map((channel) => Float32Array.from(channel));
            } catch (e) {
                hasPeaks = true;
                if (import.meta.env.DEV) {
                    console.warn('[Waveform] exportPeaks failed', { beatId: beat.id, e });
                }
                return;
            }

            hasPeaks = true;
            cacheWaveform(beat.id, { peaks, duration });

            queueMicrotask(() => {
                if (wsRef.current !== ws) return;
                ws.load(DRAW_ONLY_URL, peaks, duration).catch((e) => {
                    if (import.meta.env.DEV) {
                        console.warn('[Waveform] peaks re-render failed', { beatId: beat.id, e });
                    }
                });
            });
        };

        ws.on('ready', handleReady);
        ws.on('error', handleError);

        try {
            const loadPromise: Promise<void> | undefined = cached
                ? ws.load(DRAW_ONLY_URL, cached.peaks, cached.duration)
                : ws.load(beat.audio);

            if (loadPromise && typeof loadPromise.catch === 'function') {
                loadPromise.catch(handleError);
            }
        } catch (e) {
            handleError(e);
        }

        return () => {
            const currentWs = wsRef.current;
            if (currentWs) {
                try {
                    currentWs.un('ready', handleReady);
                    currentWs.un('error', handleError);
                    currentWs.destroy();
                } catch {
                    /* already destroyed */
                }
            }
            wsRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isVisible]);

    /**
     * Reapply waveform height after a compact/regular breakpoint change.
     * Does not recreate WaveSurfer.
     */
    useEffect(() => {
        const ws = wsRef.current;
        const wrapperEl = wrapperRef.current;
        if (!ws || !wrapperEl) return;
        requestAnimationFrame(() => {
            ws.setOptions?.({ height: wrapperEl.clientHeight });
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [containerSize]);

    return wsRef;
}
