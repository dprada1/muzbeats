import { afterEach, describe, expect, it, vi } from 'vitest';
import { getFallbackCoverUrl } from '@/api/api';

describe('getFallbackCoverUrl', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('uses the R2 skimask object when VITE_R2_PUBLIC_URL is set', () => {
        vi.stubEnv('VITE_R2_PUBLIC_URL', 'https://pub-example.r2.dev/');
        expect(getFallbackCoverUrl()).toBe('https://pub-example.r2.dev/images/skimask.webp');
    });

    it('uses the local assets path when R2 is not configured', () => {
        vi.stubEnv('VITE_R2_PUBLIC_URL', '');
        vi.stubEnv('VITE_API_URL', '');
        expect(getFallbackCoverUrl()).toBe('/assets/images/skimask.webp');
    });
});
