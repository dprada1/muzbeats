-- Waveform drawing data so the client can paint without downloading preview MP3s.
-- JSONB: [channel0[], channel1[]], typically 1000 floats each. REAL duration in seconds.
-- initializeDatabase does NOT apply this file; run on existing DBs explicitly.

ALTER TABLE beats
    ADD COLUMN IF NOT EXISTS waveform_peaks JSONB;

ALTER TABLE beats
    ADD COLUMN IF NOT EXISTS waveform_duration REAL;

ALTER TABLE beats
    DROP CONSTRAINT IF EXISTS beats_waveform_duration_positive;

ALTER TABLE beats
    ADD CONSTRAINT beats_waveform_duration_positive
    CHECK (waveform_duration IS NULL OR waveform_duration > 0);
