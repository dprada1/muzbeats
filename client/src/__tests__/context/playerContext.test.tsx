import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { PlaybackBlobCacheProvider } from '@/context/PlaybackBlobCache';
import type { Beat } from '@/types/Beat';

const flushEffects = async (): Promise<void> => {
    await act(async () => Promise.resolve());
};

/** play() fetches a blob asynchronously; poll until playback actually starts. */
const playAndWait = async (
    result: { current: ReturnType<typeof usePlayer> },
    beat: Beat,
): Promise<void> => {
    act(() => {
        result.current.play(beat);
    });
    await waitFor(() => {
        expect(result.current.isPlaying).toBe(true);
        expect(result.current.audio?.src).toMatch(/^blob:/);
    });
};

beforeAll(() => {
    vi.spyOn(Audio.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(Audio.prototype, 'pause').mockImplementation(() => {});
    if (!URL.createObjectURL) {
        URL.createObjectURL = vi.fn(() => 'blob:mock') as typeof URL.createObjectURL;
    }
    if (!URL.revokeObjectURL) {
        URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL;
    }
});

afterAll(() => vi.restoreAllMocks());

describe('PlayerContext', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({
                ok: true,
                blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }),
            }),
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const wrapper = ({ children }: { children?: React.ReactNode }) => (
        <PlaybackBlobCacheProvider>
            <PlayerProvider>
                {children}
            </PlayerProvider>
        </PlaybackBlobCacheProvider>
    );

    const beat: Beat = {
        id: '1',
        title: 'Test Beat',
        key: 'Cmaj',
        bpm: 100,
        price: 1,
        audio: '/test.mp3',
        cover: '/test.webp',
    };

    const otherBeat: Beat = {
        ...beat,
        id: '2',
        title: 'Other Beat',
        audio: '/other.mp3',
    };

    it('exposes default state', async () => {
        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();

        expect(result.current.currentBeat).toBeNull();
        expect(result.current.isPlaying).toBe(false);
        expect(result.current.loadingBeatId).toBeNull();
        expect(result.current.isLoop).toBe(false);
        expect(result.current.audio).toBeNull();
    });

    it('play() sets track and starts playback', async () => {
        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();
        vi.clearAllMocks();

        await playAndWait(result, beat);

        expect(result.current.currentBeat).toEqual(beat);
        expect(Audio.prototype.play).toHaveBeenCalled();
    });

    it('pause() stops playback', async () => {
        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();
        vi.clearAllMocks();

        await playAndWait(result, beat);
        await act(async () => {
            result.current.pause();
        });

        expect(result.current.isPlaying).toBe(false);
        expect(Audio.prototype.pause).toHaveBeenCalled();
    });

    it('toggle() switches play and pause correctly', async () => {
        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();

        await playAndWait(result, beat);
        await flushEffects();
        vi.clearAllMocks();

        await act(async () => result.current.toggle());
        expect(Audio.prototype.pause).toHaveBeenCalled();

        vi.clearAllMocks();
        await act(async () => result.current.toggle());
        expect(Audio.prototype.play).toHaveBeenCalled();
    });

    it('toggleLoop() flips loop state on audio', async () => {
        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();
        vi.clearAllMocks();

        const before: boolean = result.current.isLoop;
        act(() => result.current.toggleLoop());
        expect(result.current.isLoop).toBe(!before);
        expect(result.current.audio?.loop).toBe(result.current.isLoop);
    });

    it('throws when usePlayer is used outside PlayerProvider', () => {
        expect(() => renderHook(() => usePlayer())).toThrow(
            'usePlayer must be used inside <PlayerProvider>'
        );
    });

    it('sets loadingBeatId while the mp3 is fetching, then clears it', async () => {
        let finishFetch: ((value: unknown) => void) | undefined;
        vi.stubGlobal(
            'fetch',
            vi.fn().mockReturnValue(
                new Promise((resolve) => {
                    finishFetch = resolve;
                }),
            ),
        );

        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();

        act(() => {
            result.current.play(beat);
        });

        expect(result.current.loadingBeatId).toBe(beat.id);
        expect(result.current.isPlaying).toBe(false);
        expect(result.current.currentBeat).toEqual(beat);

        await act(async () => {
            finishFetch?.({
                ok: true,
                blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }),
            });
        });

        await waitFor(() => {
            expect(result.current.loadingBeatId).toBeNull();
            expect(result.current.isPlaying).toBe(true);
            expect(result.current.audio?.src).toMatch(/^blob:/);
        });
    });

    it('pause() during a fetch cancels loading and does not start playback', async () => {
        let finishFetch: ((value: unknown) => void) | undefined;
        vi.stubGlobal(
            'fetch',
            vi.fn().mockReturnValue(
                new Promise((resolve) => {
                    finishFetch = resolve;
                }),
            ),
        );

        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();

        act(() => {
            result.current.play(beat);
        });
        expect(result.current.loadingBeatId).toBe(beat.id);

        await act(async () => {
            result.current.pause();
        });
        expect(result.current.loadingBeatId).toBeNull();
        expect(result.current.isPlaying).toBe(false);

        await act(async () => {
            finishFetch?.({
                ok: true,
                blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mpeg' }),
            });
        });
        await flushEffects();

        expect(result.current.loadingBeatId).toBeNull();
        expect(result.current.isPlaying).toBe(false);
        expect(Audio.prototype.play).not.toHaveBeenCalled();
    });

    it('does not set loadingBeatId when switching back to a beat already in the LRU', async () => {
        const { result } = renderHook(() => usePlayer(), { wrapper });
        await flushEffects();

        await playAndWait(result, beat);
        await act(async () => {
            result.current.pause();
        });
        await playAndWait(result, otherBeat);
        await act(async () => {
            result.current.pause();
        });

        const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
        fetchMock.mockClear();

        act(() => {
            result.current.play(beat);
        });

        expect(result.current.loadingBeatId).toBeNull();
        expect(result.current.currentBeat).toEqual(beat);
        expect(fetchMock).not.toHaveBeenCalled();

        await waitFor(() => {
            expect(result.current.loadingBeatId).toBeNull();
            expect(result.current.isPlaying).toBe(true);
        });
    });
});
