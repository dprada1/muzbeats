import { useEffect } from 'react';
import type { RefObject } from 'react';
import type WaveSurfer from 'wavesurfer.js';
import type { Beat } from '@/types/Beat';

type InteractionParams = {
    wsRef: RefObject<WaveSurfer | null>;
    audio: HTMLAudioElement | null;
    isCurrentBeatInPlayer: boolean;
    beat: Beat;
    play: (beat: Beat, startTime?: number) => void;
    saveResumePosition: (id: string, t: number) => void;
    getDur: () => number; // accessor to compute seconds from progress if needed
};

/**
 * useWaveSurferInteraction
 * Wires user interaction on the waveform to control the global <audio>:
 * - Clicking/dragging seeks to a specific second.
 * - If the card is inactive, starts that beat and then seeks.
 * - Handles both 'interaction' (no args) and 'seek' (progress ratio) variants.
 * - Updates the resume-position cache when the user scrubs.
 */
export function useWaveSurferInteraction({
    wsRef, audio, isCurrentBeatInPlayer, beat, play, saveResumePosition, getDur
}: InteractionParams): void {
    useEffect(() => {
        const ws = wsRef.current;
        if (!ws || !audio) return;

        // Unified “start or seek” action
        const startOrSeek = (sec: number) => {
            saveResumePosition(beat.id, sec); // keep resume point fresh

            if (!isCurrentBeatInPlayer) {
                play(beat, sec);
                return;
            }
            // already active: just seek (and resume if paused)
            audio.currentTime = sec;
            if (audio.paused) audio.play().catch(() => null);
        };

        const onClick = (relativeX: number) => {
            const d = getDur();
            if (!Number.isFinite(relativeX) || !Number.isFinite(d) || d <= 0) return;
            const sec = Math.min(d, Math.max(0, relativeX * d));
            startOrSeek(sec);
        };

        ws.on('click', onClick);

        return () => {
            ws.un('click', onClick);
        };
    }, [wsRef, audio, isCurrentBeatInPlayer, beat, play, saveResumePosition, getDur]);
}
