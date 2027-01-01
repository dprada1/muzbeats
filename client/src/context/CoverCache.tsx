import {
    createContext, 
    useCallback,
    useContext,
    useMemo,
    useRef,
    type ReactNode
} from 'react';

const MAX_CACHED_COVERS = 32;

type CoverEntry = { blobUrl: string };

function touch(order: string[], id: string): void {
    const index = order.indexOf(id);
    if (index > -1) order.splice(index, 1);
    order.push(id);
}

type CoverCache = {
    getCoverObjectUrl: (src: string) => Promise<string>;
};

const CoverCacheContext = createContext<CoverCache>({
    getCoverObjectUrl: async () => {
        throw new Error('CoverCacheProvider is missing');
    },
});

export function CoverCacheProvider({ children }: { children: ReactNode }) {
    const entriesRef = useRef<Record<string, CoverEntry>>({});
    const orderRef = useRef<string[]>([]);
    const inflightRef = useRef<Record<string, Promise<string>>>({});

    const getCoverObjectUrl = useCallback(async (src: string): Promise<string> => {
        if (src.startsWith('blob:') || src.startsWith('data:')) return src;

        const existing: CoverEntry = entriesRef.current[src];
        if (existing) {
            touch(orderRef.current, src);
            return existing.blobUrl;
        }

        const inflight: Promise<string> = inflightRef.current[src];
        if (inflight) return inflight;

        const request: Promise<string> = (async () => {
            try {
                const response: Response = await fetch(src, { cache: 'no-store' });
                if (!response.ok) throw new Error(`Cover fetch failed: ${response.status}`);
                const contentType = (response.headers.get('content-type') || '').toLowerCase();
                // Pages returns 200 text/html for unknown paths. Caching that blob
                // would paint a broken cover and skip the skimask fallback.
                if (contentType && !contentType.startsWith('image/')) {
                    throw new Error(`Cover fetch failed: not an image (${contentType})`);
                }
                const blob: Blob = await response.blob();
                const blobUrl: string = URL.createObjectURL(blob);

                const order: string[] = orderRef.current;
                const entries: Record<string, CoverEntry> = entriesRef.current;
                if (!(src in entries) && order.length >= MAX_CACHED_COVERS) {
                    const evicted: string | undefined = order.shift();
                    if (evicted && entries[evicted]) {
                        URL.revokeObjectURL(entries[evicted].blobUrl);
                        delete entries[evicted];
                    }
                }
                entries[src] = { blobUrl };
                touch(order, src);
                return blobUrl;
            } catch (error) {
                // Do not return the network URL — <img src=https> feeds Chrome's image cache.
                throw error;
            }
        })();

        inflightRef.current[src] = request;
        try {
            return await request;
        } finally {
            delete inflightRef.current[src];
        }
    }, []);

    const value = useMemo(() => ({ getCoverObjectUrl }), [getCoverObjectUrl]);

    return (
        <CoverCacheContext.Provider value={value}>
            {children}
        </CoverCacheContext.Provider>
    );
}

export function useCoverCache() {
    return useContext(CoverCacheContext);
}
