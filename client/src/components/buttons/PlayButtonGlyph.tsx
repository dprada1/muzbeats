import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

type Props = {
    isLoading: boolean;
    isPlaying: boolean;
    play: ReactNode;
    pause: ReactNode;
    spinnerClassName?: string;
};

/** Play / pause icon, or a spinner while this beat's MP3 is still fetching. */
export default function PlayButtonGlyph({
    isLoading,
    isPlaying,
    play,
    pause,
    spinnerClassName = 'size-4 animate-spin',
}: Props) {
    if (isLoading) {
        return <Loader2 className={spinnerClassName} aria-hidden />;
    }
    return <>{isPlaying ? pause : play}</>;
}
