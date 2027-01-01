import React from 'react';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoverCacheProvider, useCoverCache } from '@/context/CoverCache';

const wrapper = ({ children }: { children?: React.ReactNode }) => (
    <CoverCacheProvider>{children}</CoverCacheProvider>
);

describe('CoverCache', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('rejects a 200 HTML response so a missing cover can fall back', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({
                ok: true,
                status: 200,
                headers: { get: () => 'text/html; charset=utf-8' },
                blob: async () => new Blob(['<!doctype html>'], { type: 'text/html' }),
            }),
        );

        const { result } = renderHook(() => useCoverCache(), { wrapper });

        await expect(result.current.getCoverObjectUrl('/assets/images/skimask.webp')).rejects.toThrow(
            /not an image/,
        );
    });

    it('caches an image blob as an object URL', async () => {
        if (!URL.createObjectURL) {
            URL.createObjectURL = vi.fn(() => 'blob:cover') as typeof URL.createObjectURL;
        } else {
            vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cover');
        }

        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({
                ok: true,
                status: 200,
                headers: { get: () => 'image/webp' },
                blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
            }),
        );

        const { result } = renderHook(() => useCoverCache(), { wrapper });
        await expect(
            result.current.getCoverObjectUrl('https://cdn.example/images/skimask.webp'),
        ).resolves.toBe('blob:cover');
    });
});
