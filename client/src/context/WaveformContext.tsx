import React, { createContext, useCallback, useContext, useMemo, useRef } from 'react';

/**
 * Drawing data for one beat's waveform.
 *
 * Deliberately NOT an AudioBuffer. A decoded buffer costs
 * `sampleRate * channels * 4` bytes per second (~11MB for a typical beat), so a
 * handful of them dominates the whole JS heap. Peaks are the downsampled
 * envelope WaveSurfer actually draws: a fixed number of floats per channel
 * (see PEAKS_MAX_LENGTH in useWaveSurferInit), a few KB per beat.
 */
export type CachedWaveform = {
    /** One Float32Array per rendered channel, values in -1..1. */
    peaks: Float32Array[];
    /** Track length in seconds; WaveSurfer needs it to rebuild a buffer from peaks. */
    duration: number;
};

type WaveformMap = Record<string, CachedWaveform>;
type PositionMap = Record<string, number>;

interface WaveformCache {
    /** Cached peaks for a beat, or undefined on a miss. Reading marks the entry most-recently-used. */
    getWaveform: (id: string) => CachedWaveform | undefined;
    cacheWaveform: (id: string, entry: CachedWaveform) => void;
    positions: PositionMap;
    saveResumePosition: (id: string, pos: number) => void;
    clearCache: () => void;
}

const WaveformCacheContext = createContext<WaveformCache>({
    getWaveform: () => undefined,
    cacheWaveform: () => {},
    positions: {},
    saveResumePosition: () => {},
    clearCache: () => {},
});

/**
 * Max cached waveforms. At ~8KB each this holds a whole catalog for ~1MB, so a
 * user can scroll the store end to end and back without ever re-downloading or
 * re-decoding an MP3 just to redraw a waveform.
 */
const MAX_CACHED_WAVEFORMS = 150;

/**
 * Max cached resume positions. A position is one number, so the only reason to
 * bound this is to stop the map growing forever in a long session.
 */
const MAX_CACHED_POSITIONS = 500;

/** Move an id to the most-recently-used end of an LRU order list. */
function touch(order: string[], id: string): void {
    const index = order.indexOf(id);
    if (index > -1) {
        order.splice(index, 1);
    }
    order.push(id);
}

export const WaveformCacheProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const waveformsRef = useRef<WaveformMap>({});
    const positionsRef = useRef<PositionMap>({});
    // Access order for LRU eviction (oldest first)
    const waveformOrderRef = useRef<string[]>([]);
    const positionOrderRef = useRef<string[]>([]);

    const getWaveform = useCallback((id: string): CachedWaveform | undefined => {
        const entry = waveformsRef.current[id];
        if (!entry) return undefined;
        // A read is a use. Without this the cache degrades into insertion-order FIFO.
        touch(waveformOrderRef.current, id);
        return entry;
    }, []);

    const cacheWaveform = useCallback((id: string, entry: CachedWaveform): void => {
        const waveforms: WaveformMap = waveformsRef.current;
        const order: string[] = waveformOrderRef.current;

        if (!waveforms[id] && order.length >= MAX_CACHED_WAVEFORMS) {
            const evictedId = order.shift();
            if (evictedId) {
                // Resume positions are cheap and outlive their waveform on purpose.
                delete waveforms[evictedId];
                if (import.meta.env.DEV) {
                    console.log(`[WaveformCache] Evicted: ${evictedId.slice(0, 8)}...`);
                }
            }
        }

        waveforms[id] = entry;
        touch(order, id);

        if (import.meta.env.DEV) {
            console.log(`[WaveformCache] Cached: ${id.slice(0, 8)}... | Size: ${order.length}/${MAX_CACHED_WAVEFORMS}`);
        }
    }, []);

    const saveResumePosition = useCallback((id: string, pos: number): void => {
        const positions: PositionMap = positionsRef.current;
        const order: string[] = positionOrderRef.current;

        // Called on every <audio> timeupdate, so the hot path stays a plain
        // assignment; only a brand new id pays for bookkeeping.
        if (!(id in positions)) {
            if (order.length >= MAX_CACHED_POSITIONS) {
                const evictedId = order.shift();
                if (evictedId) delete positions[evictedId];
            }
            order.push(id);
        }

        positions[id] = pos;
    }, []);

    const clearCache = useCallback((): void => {
        waveformsRef.current = {};
        positionsRef.current = {};
        waveformOrderRef.current = [];
        positionOrderRef.current = [];
    }, []);

    // Stable value: every consumer re-renders if this object's identity changes.
    const value: WaveformCache = useMemo<WaveformCache>(
        () => ({
            getWaveform,
            cacheWaveform,
            positions: positionsRef.current,
            saveResumePosition,
            clearCache,
        }),
        [getWaveform, cacheWaveform, saveResumePosition, clearCache],
    );

    return (
        <WaveformCacheContext.Provider value={value}>
            {children}
        </WaveformCacheContext.Provider>
    );
};

export function useWaveformCache() {
    return useContext(WaveformCacheContext);
}
