export type Beat = {
    id:    string;
    title: string;
    key:   string;
    bpm:   number;
    price: number;
    audio: string;
    cover: string;
    peaks?: number[][];
    duration?: number;
};
