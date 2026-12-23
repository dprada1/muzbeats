/**
 * Backfill beats.waveform_peaks / waveform_duration from local MP3s via ffmpeg.
 *
 * Requires: ffmpeg on PATH, local Postgres via DB_* or DATABASE_URL,
 * MP3s under public/ (same paths as audio_path), and migration 004 applied.
 *
 *   npm run generate-peaks
 *   npm run generate-peaks -- --force
 *   npm run generate-peaks -- --id <beat-uuid>
 *   npm run generate-peaks -- --yes          # skip y/n confirm (CI / automation)
 */

import dotenv from 'dotenv';
import { spawn } from 'child_process';
import { createInterface } from 'readline';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pool from '@/config/database.js';
import { getEnv } from '@/config/env.js';
import { isValidUUIDv4 } from '@/config/checkoutLimits.js';
import {
    WAVEFORM_DECODE_SAMPLE_RATE,
    WAVEFORM_PEAKS_CHANNELS,
    peaksFromInterleavedF32,
} from '@/utils/waveformPeaks.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ROOT = path.join(__dirname, '../../public');

type Args = {
    force: boolean;
    yes: boolean;
    beatId: string | null;
};

function printHelp(): void {
    console.log(`
Backfill waveform_peaks / waveform_duration from local MP3s.

Usage:
  npm run generate-peaks -- [--force] [--id <uuid>] [--yes] [--help]

Options:
  --force   Recompute all selected rows (ignore existing peaks)
  --id      Only process this beat UUID
  --yes     Skip the interactive database confirmation
  --help    Show this help
`);
}

function parseArgs(argv: string[]): Args {
    const out: Args = { force: false, yes: false, beatId: null };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--force') out.force = true;
        else if (a === '--yes' || a === '-y') out.yes = true;
        else if (a === '--help' || a === '-h') {
            printHelp();
            process.exit(0);
        } else if (a === '--id') {
            const id = argv[++i];
            if (!id || id.startsWith('--')) {
                throw new Error('--id requires a beat UUID');
            }
            out.beatId = id;
        }
    }
    return out;
}

/** Safe-to-print target DB (no password). Mirrors pool config in database.ts. */
function describeTargetDatabase(): { source: string; host: string; port: string; database: string; user: string } {
    const databaseURL = getEnv('DATABASE_URL');
    if (databaseURL) {
        const url = new URL(databaseURL.replace(/^postgres(ql)?:/i, 'http:'));
        return {
            source: 'DATABASE_URL',
            host: url.hostname || '(unknown)',
            port: url.port || '5432',
            database: decodeURIComponent(url.pathname.replace(/^\//, '')) || '(unknown)',
            user: decodeURIComponent(url.username) || '(unset)',
        };
    }
    return {
        source: 'DB_*',
        host: getEnv('DB_HOST') || 'localhost',
        port: getEnv('DB_PORT') || '5432',
        database: getEnv('DB_NAME') || (process.env.NODE_ENV === 'production' ? 'muzbeats' : 'muzbeats_dev'),
        user: getEnv('DB_USER') || 'postgres',
    };
}

function askYesNo(question: string): Promise<boolean> {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => {
        rl.question(question, (answer) => {
            rl.close();
            const normalized = answer.trim().toLowerCase();
            resolve(normalized === 'y' || normalized === 'yes');
        });
    });
}

async function confirmDatabaseOrExit(skipConfirm: boolean): Promise<void> {
    const target = describeTargetDatabase();
    console.log('Target database (from env / defaults):');
    console.log(`  source:   ${target.source}`);
    console.log(`  host:     ${target.host}`);
    console.log(`  port:     ${target.port}`);
    console.log(`  database: ${target.database}`);
    console.log(`  user:     ${target.user}`);

    if (skipConfirm) {
        console.log('Skipping confirmation (--yes).');
        return;
    }

    if (!process.stdin.isTTY) {
        console.error('Non-interactive stdin: pass --yes to proceed, or run in a TTY.');
        process.exit(1);
    }

    const ok = await askYesNo('Proceed with peak generation on this database? [y/N] ');
    if (!ok) {
        console.log('Aborted.');
        process.exit(0);
    }
}

function decodeMp3ToInterleavedF32(filePath: string): Promise<Float32Array> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        const ff = spawn('ffmpeg', [
            '-nostdin',
            '-v', 'error',
            '-i', filePath,
            '-f', 'f32le',
            '-acodec', 'pcm_f32le',
            '-ac', String(WAVEFORM_PEAKS_CHANNELS),
            '-ar', String(WAVEFORM_DECODE_SAMPLE_RATE),
            'pipe:1',
        ]);
        ff.stdout.on('data', (c: Buffer) => chunks.push(c));
        let err = '';
        ff.stderr.on('data', (c: Buffer) => { err += c.toString(); });
        ff.on('error', reject);
        ff.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`ffmpeg exited ${code}: ${err}`));
                return;
            }
            const buf = Buffer.concat(chunks);
            resolve(new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4));
        });
    });
}

function localMp3Path(audioPath: string): string {
    const rel = audioPath.startsWith('/') ? audioPath.slice(1) : audioPath;
    return path.join(PUBLIC_ROOT, rel);
}

async function selectBeats(args: Args): Promise<{ id: string; audio_path: string }[]> {
    if (args.beatId) {
        if (!isValidUUIDv4(args.beatId)) {
            throw new Error(`--id must be a valid UUID v4 (got: ${args.beatId})`);
        }
        const result = await pool.query<{ id: string; audio_path: string }>(
            args.force
                ? 'SELECT id, audio_path FROM beats WHERE id = $1'
                : `SELECT id, audio_path FROM beats
                   WHERE id = $1 AND (waveform_peaks IS NULL OR waveform_duration IS NULL)`,
            [args.beatId],
        );
        return result.rows;
    }

    const result = await pool.query<{ id: string; audio_path: string }>(
        args.force
            ? 'SELECT id, audio_path FROM beats ORDER BY created_at DESC'
            : `SELECT id, audio_path FROM beats
               WHERE waveform_peaks IS NULL OR waveform_duration IS NULL
               ORDER BY created_at DESC`,
    );
    return result.rows;
}

async function main(): Promise<void> {
    const args = parseArgs(process.argv.slice(2));
    await confirmDatabaseOrExit(args.yes);

    const rows: { id: string, audio_path: string }[] = await selectBeats(args);
    console.log(
        `Rows to process: ${rows.length} (force=${args.force}`
        + (args.beatId ? `, id=${args.beatId}` : '')
        + ')',
    );

    if (rows.length === 0) {
        console.log('Nothing to do.');
        await pool.end();
        return;
    }

    let ok = 0;
    let skipped = 0;
    let failed = 0;

    for (const row of rows) {
        const filePath = localMp3Path(row.audio_path);
        if (!existsSync(filePath)) {
            console.warn(`Missing file for ${row.id}: ${filePath}`);
            skipped += 1;
            continue;
        }
        try {
            const pcm = await decodeMp3ToInterleavedF32(filePath);
            const { peaks, duration } = peaksFromInterleavedF32(
                pcm,
                WAVEFORM_PEAKS_CHANNELS,
                WAVEFORM_DECODE_SAMPLE_RATE,
            );
            await pool.query(
                `UPDATE beats SET waveform_peaks = $1::jsonb, waveform_duration = $2, updated_at = CURRENT_TIMESTAMP
                 WHERE id = $3`,
                [JSON.stringify(peaks), duration, row.id],
            );
            ok += 1;
            console.log(`OK ${row.id} duration=${duration.toFixed(1)}s`);
        } catch (e) {
            failed += 1;
            console.error(`FAIL ${row.id}`, e);
        }
    }

    console.log(`Done. ok=${ok} skipped=${skipped} failed=${failed}`);
    await pool.end();
    if (failed > 0) process.exit(1);
}

main().catch(async (e) => {
    console.error(e);
    try {
        await pool.end();
    } catch {
        /* ignore */
    }
    process.exit(1);
});
