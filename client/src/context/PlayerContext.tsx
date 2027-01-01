import {
    createContext,
    useContext,
    useRef,
    useState,
    useEffect,
    type ReactNode,
} from 'react';
import type { Beat } from '@/types/Beat';
import { usePlaybackBlobCache } from '@/context/PlaybackBlobCache';

interface PlayerContextType {
    currentBeat: Beat | null;
    isPlaying: boolean;
    audio: HTMLAudioElement | null;
    isLoop: boolean;
    play: (beat: Beat, startTime?: number) => void;
    pause: () => void;
    toggle: () => void;
    toggleLoop: () => void;
}

const PlayerContext = createContext<PlayerContextType | undefined>(undefined);

/** Next play generation. Wraps to 1 at MAX_SAFE_INTEGER so the id stays an exact integer. 0 means no play yet. */
function nextPlayGen(current: number): number {
    return current >= Number.MAX_SAFE_INTEGER ? 1 : current + 1;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
    const [currentBeat, setCurrentBeat] = useState<Beat | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isLoop, setIsLoop] = useState(false);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const currentBeatRef = useRef<Beat | null>(null);
    const isPlayingRef = useRef(false);
    const playGenRef = useRef(0);
    const { getPlaybackObjectUrl } = usePlaybackBlobCache();

    useEffect(() => {
        currentBeatRef.current = currentBeat;
    }, [currentBeat]);

    useEffect(() => {
        isPlayingRef.current = isPlaying;
    }, [isPlaying]);

    useEffect(() => {
        if (!audioRef.current) audioRef.current = new Audio();
        const audio: HTMLAudioElement = audioRef.current;

        const onPlay = () => setIsPlaying(true);
        const onPause = () => setIsPlaying(false);

        audio.addEventListener('play', onPlay);
        audio.addEventListener('pause', onPause);
        audio.addEventListener('ended', onPause);

        const key = (e: KeyboardEvent) => {
            const tag: string = (e.target as HTMLElement).tagName;
            const isTyping: boolean =
                tag === 'INPUT' ||
                tag === 'TEXTAREA' ||
                (e.target as HTMLElement).isContentEditable;

            if (e.code === 'Space' && !isTyping) {
                e.preventDefault();
                toggleRef.current();
            }
            if (e.code === 'MediaPlayPause') toggleRef.current();
        };
        window.addEventListener('keydown', key);

        return () => {
            audio.removeEventListener('play', onPlay);
            audio.removeEventListener('pause', onPause);
            audio.removeEventListener('ended', onPause);
            window.removeEventListener('keydown', key);
        };
    }, []);

    const play = (beat: Beat, startTime: number = 0) => {
        if (!audioRef.current) return;

        const audio: HTMLAudioElement = audioRef.current;
        const sameTrack: boolean = currentBeatRef.current?.audio === beat.audio;

        if (sameTrack) {
            if (startTime > 0) {
                try { audio.currentTime = startTime; } catch { /* ignore */ }
            }
            audio.play().catch(console.error);
            setIsPlaying(true);
            return;
        }

        const gen = nextPlayGen(playGenRef.current);
        playGenRef.current = gen;
        setCurrentBeat(beat);
        currentBeatRef.current = beat;

        void (async () => {
            try {
                const objectUrl = await getPlaybackObjectUrl(beat.audio);
                if (playGenRef.current !== gen || !audioRef.current) return;
                audio.src = objectUrl;
                audio.loop = isLoop;
                audio.currentTime = startTime;
                await audio.play();
                if (playGenRef.current !== gen) return;
                setIsPlaying(true);
            } catch (e) {
                console.error(e);
            }
        })();
    };

    const pause = () => {
        if (audioRef.current) {
            audioRef.current.pause();
            setIsPlaying(false);
        }
    };

    const toggle = () => {
        const beat = currentBeatRef.current;
        if (!audioRef.current || !beat) return;
        isPlayingRef.current ? pause() : play(beat);
    };

    const toggleRef = useRef(toggle);
    toggleRef.current = toggle;

    const toggleLoop = () => {
        if (!audioRef.current) return;
        const next = !isLoop;
        audioRef.current.loop = next;
        setIsLoop(next);
    };

    return (
        <PlayerContext.Provider
            value={{
                currentBeat,
                isPlaying,
                isLoop,
                audio: audioRef.current,
                play,
                pause,
                toggle,
                toggleLoop,
            }}
        >
            {children}
        </PlayerContext.Provider>
    );
}

export function usePlayer() {
    const ctx = useContext(PlayerContext);
    if (!ctx) throw new Error('usePlayer must be used inside <PlayerProvider>');
    return ctx;
}
