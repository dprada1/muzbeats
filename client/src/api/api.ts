/**
 * Get the base API URL
 * In development, uses relative paths (proxied by Vite)
 * In production, uses VITE_API_URL environment variable or falls back to relative
 */
export function getApiUrl(): string {
    // In production, use VITE_API_URL if set
    if (import.meta.env.VITE_API_URL) {
        return import.meta.env.VITE_API_URL;
    }
    
    // In development, use relative paths (Vite proxy handles it)
    // In production without VITE_API_URL, also use relative (might work if same domain)
    return '';
}

/**
 * Build a full API URL from a path
 * @param path - API path (e.g., '/api/beats' or 'api/beats')
 * @returns Full URL to the API endpoint
 */
export function apiUrl(path: string): string {
    const baseUrl = getApiUrl();
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    
    if (baseUrl) {
        // Remove trailing slash from baseUrl if present
        const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
        return `${cleanBase}${cleanPath}`;
    }
    
    // No base URL, use relative path
    return cleanPath;
}

/**
 * Get the R2 public URL for assets (images, audio files)
 * @returns R2 public URL if configured, otherwise empty string
 */
export function getR2PublicUrl(): string {
    if (import.meta.env.VITE_R2_PUBLIC_URL) {
        const url = import.meta.env.VITE_R2_PUBLIC_URL;
        return url.endsWith('/') ? url.slice(0, -1) : url;
    }
    return '';
}

/**
 * Default cover when a beat has no art, or when the custom cover fails to load.
 * Deployed frontends must use R2: Pages serves the SPA shell for unknown paths,
 * and the staging/prod API image does not ship gitignored `.webp` files.
 * Local Vite has no R2 URL, so the path stays on `/assets/images` and is proxied
 * to the API server.
 */
export function getFallbackCoverUrl(): string {
    const r2PublicUrl = getR2PublicUrl();
    if (r2PublicUrl) {
        return `${r2PublicUrl}/images/skimask.webp`;
    }
    return assetUrl('/assets/images/skimask.webp');
}

/**
 * Get the base URL for static assets (images, audio files)
 * Assets are served from the backend, so we use the same base URL as the API
 * @returns Base URL for assets
 */
export function getAssetUrl(): string {
    return getApiUrl();
}

/**
 * Build a full asset URL from a path
 * @param path - Asset path (e.g., '/assets/images/skimask.webp' or 'assets/beats/mp3/beat.mp3')
 *               Can also be a full URL (e.g., 'https://r2.dev/beats/mp3/beat.mp3') from R2
 * @returns Full URL to the asset
 */
export function assetUrl(path: string): string {
    // If path is already a full URL (from R2), return as-is
    if (path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }
    
    const baseUrl = getAssetUrl();
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    
    if (baseUrl) {
        // Remove trailing slash from baseUrl if present
        const cleanBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
        return `${cleanBase}${cleanPath}`;
    }
    
    // No base URL, use relative path
    return cleanPath;
}

/**
 * Transform a beat object to use full asset URLs for audio and cover
 * @param beat - Beat object with relative asset paths
 * @returns Beat object with full asset URLs
 */
export function transformBeatAssets<T extends { audio: string; cover: string }>(beat: T): T {
    return {
        ...beat,
        audio: assetUrl(beat.audio),
        cover: assetUrl(beat.cover),
    };
}

/**
 * Transform an array of beat objects to use full asset URLs
 * @param beats - Array of beat objects with relative asset paths
 * @returns Array of beat objects with full asset URLs
 */
export function transformBeatsAssets<T extends { audio: string; cover: string }>(beats: T[]): T[] {
    return beats.map(transformBeatAssets);
}

