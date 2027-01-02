import { FaPlay, FaPause, FaTrash } from 'react-icons/fa6';
import { usePlayer } from '@/context/PlayerContext';
import { useCart } from '@/context/CartContext';
import type { Beat } from '@/types/Beat';
import BeatCoverImage from '@/components/BeatCoverImage';
import PlayButtonGlyph from '@/components/buttons/PlayButtonGlyph';

interface Props {
    beat: Beat;
}

export default function BeatCardCart({ beat }: Props) {
    const { removeFromCart } = useCart();
    const { play, pause, isPlaying, currentBeat, loadingBeatId } = usePlayer();
    const isThisLoading = loadingBeatId === beat.id;
    const active = currentBeat?.id === beat.id && isPlaying && !isThisLoading;

    return (
        <div className="w-full max-w-full overflow-hidden rounded-2xl bg-card-secondary p-3 sm:p-4
                        flex items-start gap-3 sm:gap-4">
            {/* Cover + overlay play */}
            <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0">
                <BeatCoverImage
                    src={beat.cover}
                    alt={beat.title}
                    className="w-full h-full rounded-xl object-cover"
                />
                <button
                    aria-label={isThisLoading ? 'Loading preview' : active ? 'Pause preview' : 'Play preview'}
                    aria-busy={isThisLoading}
                    onClick={isThisLoading || active ? pause : () => play(beat)}
                    className="absolute inset-0 grid place-items-center rounded-xl
                               bg-black/0 hover:bg-black/20 focus:bg-black/20 transition no-ring cursor-pointer"
                >
                    <span className="grid place-items-center rounded-full p-2 bg-black/60 opacity-70
                                     hover:opacity-100 focus:opacity-100 transition">
                        <PlayButtonGlyph
                            isLoading={isThisLoading}
                            isPlaying={active}
                            play={<FaPlay className="text-white text-sm" />}
                            pause={<FaPause className="text-white text-sm" />}
                            spinnerClassName="size-3.5 animate-spin text-white"
                        />
                    </span>
                </button>
            </div>

            {/* Right column */}
            <div className="min-w-0 flex-1">
                {/* Title */}
                <h3 className="truncate w-full text-sm sm:text-lg font-semibold">
                    {beat.title}
                </h3>

                {/* Meta + price (left) and Remove (right) */}
                <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="min-w-0 leading-tight">
                        <p className="text-xs sm:text-sm text-zinc-400 truncate">
                            {beat.key} · {beat.bpm} BPM
                        </p>
                        <p className="text-sm sm:text-lg font-semibold mt-1">${beat.price?.toFixed(2)}</p>
                    </div>

                    <button
                        onClick={() => removeFromCart(beat.id)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-2 rounded-full
                                   bg-waveform-bg text-red-400 hover:bg-hover-darker hover:text-red-300
                                   active:scale-[1.02] transition no-ring cursor-pointer"
                        aria-label="Remove from cart"
                    >
                        <FaTrash className="text-sm" />
                        <span className="text-sm sm:text-base">Remove</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
