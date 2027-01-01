export type Beat = {
    id:    string;
    title: string;
    key:   string;
    bpm:   number;
    price: number;
    audio: string;
    cover: string;
    /** Present when requested (`?peaks=true`) or on GET by id after backfill. */
    peaks?: number[][];
    duration?: number;
};
