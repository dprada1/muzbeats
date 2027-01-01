import { useEffect, useState } from "react";
import { useCoverCache } from "@/context/CoverCache";
import BeatCardStore from "./BeatCardStore";
import BeatCardStoreSkeleton from "./BeatCardStoreSkeleton";
import type { Beat } from "@/types/Beat";

/**
 * Store-list beat card that shows a skeleton until its assets have settled.
 *
 * Mounts BeatCardStore immediately but keeps it behind the skeleton (opacity 0)
 * until both `coverReady` and `waveReady` are true, so a half-drawn card is never
 * shown. Cover preload failures still set `coverReady` so a bad image cannot trap
 * the skeleton forever (BeatCoverImage handles the visual fallback).
 *
 * There is no viewport gate here. StorePage's virtualizer decides which rows
 * exist, and a mounted row stays mounted across ~2400px of scrolling, so any
 * further gate is either too short to filter a fast scroll or long enough to show
 * skeletons during a normal one. Cart rows are not virtualized, so
 * LazyBeatCardCart still observes.
 *
 * Used by StorePage. BeatDetail renders BeatCardStore directly (no lazy wrapper).
 *
 * @param beat - Catalog beat to render once its assets have settled
 */
export default function LazyBeatCardStore({ beat }: { beat: Beat }) {
    const { getCoverObjectUrl } = useCoverCache();
    const [coverReady, setCoverReady] = useState(false);
    const [waveReady, setWaveReady] = useState(false);
    const allReady = coverReady && waveReady;

    useEffect(() => {
        let cancelled = false;
        getCoverObjectUrl(beat.cover).then(() => !cancelled && setCoverReady(true)).catch(() => {
            // If image fails to load, still mark as ready to avoid blocking forever
            if (!cancelled) setCoverReady(true);
        });
        return () => { cancelled = true; };
    }, [beat.cover, getCoverObjectUrl]);

    // Reset states when beat changes
    useEffect(() => {
        setCoverReady(false);
        setWaveReady(false);
    }, [beat.id]);

    return (
        <div className="relative">
            {/* Skeleton visible until both ready */}
            {!allReady && <BeatCardStoreSkeleton />}

            <div
                aria-hidden={!allReady}
                className={!allReady ? "absolute inset-0 opacity-0 pointer-events-none" : ""}
            >
                <BeatCardStore
                    beat={beat}
                    onWaveformReady={() => setWaveReady(true)}
                />
            </div>
        </div>
    );
}
