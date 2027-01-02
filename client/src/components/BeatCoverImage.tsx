import { useEffect, useState } from 'react';
import { getFallbackCoverUrl } from '@/api/api';
import { useCoverCache } from '@/context/CoverCache';

export const FALLBACK_COVER = getFallbackCoverUrl();

type BeatCoverImageProps = {
    src: string | null | undefined;
    alt: string;
    className?: string;
};

function isObjectUrl(url: string): boolean {
    return url.startsWith('blob:') || url.startsWith('data:');
}

/**
 * Cover image that loads through the bounded cover blob cache, then falls back
 * to skimask on failure. The network URL is never assigned to <img src>.
 */
export default function BeatCoverImage({ src, alt, className = '' }: BeatCoverImageProps) {
    const resolvedSrc = src && src.length > 0 ? src : FALLBACK_COVER;
    const { getCoverObjectUrl } = useCoverCache();
    const [coverSrc, setCoverSrc] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        setCoverSrc(null);

        const apply = (objectUrl: string) => {
            if (!cancelled && isObjectUrl(objectUrl)) setCoverSrc(objectUrl);
        };

        getCoverObjectUrl(resolvedSrc)
            .then(apply)
            .catch(() => {
                if (cancelled) return;
                if (resolvedSrc === FALLBACK_COVER) return;
                getCoverObjectUrl(FALLBACK_COVER).then(apply).catch(() => {
                    /* skimask fetch failed; leave empty rather than set a network URL */
                });
            });
        return () => { cancelled = true; };
    }, [resolvedSrc, getCoverObjectUrl]);

    if (!coverSrc) {
        return <div className={className} aria-hidden="true" />;
    }

    return (
        <img
            src={coverSrc}
            alt={alt}
            className={className}
        />
    );
}
