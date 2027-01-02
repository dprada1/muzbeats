import pool from '@/config/database.js';
import type { Beat } from '@/types/Beat.js';
import type { SearchParams } from '@/types/SearchParams.js';
import { buildSearchQuery } from '@/utils/searchQueryBuilder.js';
import { denormalizeKeyNotation } from '@/utils/keyUtils.js';
import { getR2PublicUrl } from '@/utils/r2.js';
import type { QueryResult } from 'pg';
import { logError } from '@/utils/logger.js';

interface BeatDbRow {
    id: string;
    title: string;
    key: string;
    bpm: number;
    price: string | number;
    audio_path: string;
    cover_path: string | null;
    waveform_peaks?: number[][] | null;
    waveform_duration?: string | number | null;
}

function parseDuration(value: string | number | null | undefined): number | undefined {
    if (value === null || value === undefined) return undefined;
    const n = typeof value === 'number' ? value : parseFloat(value);
    return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parsePeaks(value: number[][] | null | undefined): number[][] | undefined {
    if (!Array.isArray(value) || value.length === 0) return undefined;
    if (!value.every((ch) => Array.isArray(ch) && ch.length > 0)) return undefined;
    return value;
}

/**
 * Map database row to Beat type
 * Converts audio_path -> audio, cover_path -> cover
 * Transforms paths to R2 URLs if R2 is configured
 * Uses fallback image if cover_path is null/empty
 * Denormalizes the canonical key ("c#min") back to display form ("C♯ min")
*/
function mapDbRowToBeat(row: BeatDbRow, includePeaks: boolean): Beat {
    // Use fallback image if cover_path is null or empty
    const coverPath = row.cover_path || '/assets/images/skimask.webp';

    const beat: Beat = {
        id: row.id,
        title: row.title,
        key: denormalizeKeyNotation(row.key),
        bpm: row.bpm,
        price: typeof row.price === 'number' ? row.price : parseFloat(row.price),
        audio: getR2PublicUrl(row.audio_path),
        cover: getR2PublicUrl(coverPath),
    };

    if (includePeaks) {
        const peaks = parsePeaks(row.waveform_peaks ?? undefined);
        const duration = parseDuration(row.waveform_duration);
        if (peaks && duration !== undefined) {
            beat.peaks = peaks;
            beat.duration = duration;
        }
    }

    return beat;
}

const LIST_COLUMNS = 'id, title, key, bpm, price, audio_path, cover_path';
const LIST_COLUMNS_WITH_PEAKS = `${LIST_COLUMNS}, waveform_peaks, waveform_duration`;

/**
 * Get beats from PostgreSQL, filtered by the given search criteria.
 * Empty search criteria (all empty arrays) returns every beat.
 * @param includePeaks - when false, omit drawing data so curl stays small
*/
export async function getBeats(searchParams: SearchParams, includePeaks: boolean = false): Promise<Beat[]> {
    try {
        const { whereClause, params } = buildSearchQuery(searchParams);
        const cols = includePeaks ? LIST_COLUMNS_WITH_PEAKS : LIST_COLUMNS;
        const query =
            `SELECT ${cols} FROM beats ${whereClause} ORDER BY created_at DESC`;

        const result: QueryResult<BeatDbRow> = await pool.query(query, params);
        return result.rows.map((row) => mapDbRowToBeat(row, includePeaks));
    } catch (error) {
        logError('beatsService.getBeats', 'Failed to fetch beats from database', error);
        throw new Error('Failed to fetch beats from database');
    }
}

/**
 * Get a single beat by ID from PostgreSQL (always includes peaks when backfilled).
*/
export async function getBeatById(id: string): Promise<Beat | null> {
    try {
        const result: QueryResult<BeatDbRow> = await pool.query(
            `SELECT ${LIST_COLUMNS_WITH_PEAKS} FROM beats WHERE id = $1`,
            [id]
        );

        if (result.rows.length === 0) {
            return null;
        }

        return mapDbRowToBeat(result.rows[0], true);
    } catch (error) {
        throw new Error('Failed to fetch beat from database', { cause: error });
    }
}
