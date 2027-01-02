import {
    createContext,
    useCallback,
    useContext,
    useMemo,
    useRef,
    type ReactNode
} from 'react';

const MAX_CACHED_MP3_BLOBS = 3;

type BlobEntry = {
    blobUrl: string;
    blob: Blob;
};

function touch(order: string[], id: string): void {
    const index = order.indexOf(id);
    if (index > -1) order.splice(index, 1);
    order.push(id);
}

type PlaybackBlobCache = {
    /** Object URL for this audio URL, fetching with cache: 'no-store' on miss. */
    getPlaybackObjectUrl: (audioUrl: string) => Promise<string>;
    /** Cached object URL if this MP3 is already in the LRU. Does not fetch. */
    getCachedPlaybackObjectUrl: (audioUrl: string) => string | null;
};

const PlaybackBlobCacheContext = createContext<PlaybackBlobCache>({
    getPlaybackObjectUrl: async () => {
        throw new Error('PlaybackBlobCacheProvider is missing');
    },
    getCachedPlaybackObjectUrl: () => null,
});

export function PlaybackBlobCacheProvider({ children }: { children: ReactNode }) {
    const entriesRef = useRef<Record<string, BlobEntry>>({});
    const orderRef = useRef<string[]>([]);
    const inflightRef = useRef<Record<string, Promise<string>>>({});

    const getCachedPlaybackObjectUrl = useCallback((audioUrl: string): string | null => {
        const existing = entriesRef.current[audioUrl];
        if (!existing) return null;
        touch(orderRef.current, audioUrl);
        return existing.blobUrl;
    }, []);

    const getPlaybackObjectUrl = useCallback(async (audioUrl: string): Promise<string> => {
        const cached = getCachedPlaybackObjectUrl(audioUrl);
        if (cached) return cached;

        const inflight = inflightRef.current[audioUrl];
        if (inflight) return inflight;

        const request = (async () => {
            try {
                const response = await fetch(audioUrl, { cache: 'no-store' });
                if (!response.ok) {
                    throw new Error(`Playback fetch failed: ${response.status}`);
                }
                const blob = await response.blob();
                const blobUrl = URL.createObjectURL(blob);

                const order = orderRef.current;
                const entries = entriesRef.current;
                if (!(audioUrl in entries) && order.length >= MAX_CACHED_MP3_BLOBS) {
                    const evicted = order.shift();
                    if (evicted && entries[evicted]) {
                        URL.revokeObjectURL(entries[evicted].blobUrl);
                        delete entries[evicted];
                    }
                }
                entries[audioUrl] = { blob, blobUrl };
                touch(order, audioUrl);
                return blobUrl;
            } catch (error) {
                // Do not fall back to https — <audio src> would refill Chrome's HTTP cache.
                throw error;
            }
        })();

        inflightRef.current[audioUrl] = request;
        try {
            return await request;
        } finally {
            delete inflightRef.current[audioUrl];
        }
    }, [getCachedPlaybackObjectUrl]);

    const value = useMemo(
        () => ({ getPlaybackObjectUrl, getCachedPlaybackObjectUrl }),
        [getPlaybackObjectUrl, getCachedPlaybackObjectUrl],
    );

    return (
        <PlaybackBlobCacheContext.Provider value={value}>
            {children}
        </PlaybackBlobCacheContext.Provider>
    );
}

export function usePlaybackBlobCache() {
    return useContext(PlaybackBlobCacheContext);
}
