# Store media, memory, and waveforms

How the beat store draws cards without pinning hundreds of megabytes of MP3s in Chrome, and how we bound what we *do* keep. Pagination of the catalog JSON is **phase 2** (after peaks work).

**Related:** list virtualization in `StorePage.tsx`; client caches in `WaveformContext.tsx`; peaks column + `GET /api/beats?peaks=true`.

---

## Blob (what the word means)

A **Blob** is a browser object that holds a pile of raw bytes (an MP3 file, a JPEG, …) with a MIME type (`audio/mpeg`, `image/webp`). It is not PCM samples and not a DOM node.

`URL.createObjectURL(blob)` makes a temporary `blob:https://…` URL that only this tab can use. You can point `<audio>` or `<img>` at it. `**URL.revokeObjectURL**` drops that URL. If nothing else references the Blob, the bytes can be GC’d — **unlike** a normal `https://r2…/file.mp3` fetch, which Chrome may keep in its HTTP cache with no API for us to evict.

**Policy:** for playback (and, if we LRU covers, for images), `fetch(url, { cache: 'no-store' })` → Blob → object URL → revoke on LRU eviction. That **stops feeding** Chrome’s HTTP cache. We cannot delete files already in that cache from earlier sessions.

---

## `Cache-Control: no-store` on R2 (optional extra)

HTTP **response** header from the object store: “browsers and CDNs must not store this object.”


| Layer                                             | Who sets it               | Effect                                                                      |
| ------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------- |
| `fetch(url, { cache: 'no-store' })`               | Our JS (request)          | This **one request** should not be stored in the HTTP cache                 |
| `Cache-Control: no-store` on the MP3/cover object | R2 / bucket CORS+metadata | **Any** consumer (`<audio src=url>`, WaveSurfer, curl) is told not to cache |


Blob LRU (`fetch` + `createObjectURL`) requires **CORS** on R2 for `GET` from your site origin. `<img>` / `<audio src=https>` do not. The client **does not** fall back to the HTTPS URL on CORS failure (that would refill Chrome’s cache). Fix CORS on the public bucket so the LRU can own the bytes.

Store list covers live in `covers_cardfit/` (long edge ≤ 512). Originals stay in `covers/`.

---

## Two memories (do not mix them)


|                                                      | JS heap snapshot                            | Chrome tab (hover)                                     |
| ---------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------ |
| What                                                 | V8 objects only                             | Whole renderer: heap + HTTP/media cache + GPU + images |
| Production preview after full scroll (old draw path) | **~42 MiB** (fine)                          | **~555 MB** (95 × ~5.2 MB MP3s Chrome kept)            |
| What virtualization fixes                            | DOM, WaveSurfer instances, mounted `<img>`s | **Does not** forget fetched files                      |


Decoded **PCM** (~11 MiB/beat at WaveSurfer’s 8 kHz stereo) was worse than compressed MP3 (~5.2 MB). We do **not** cache PCM. Peaks for drawing are **~8 KB/beat** (1000 floats × 2 channels × 4 bytes).

---

## `LazyBeatCardStore` vs virtualization

**Keep a thin wrapper** (or fold it into `BeatCardStore`). It is **not** a viewport gate.


|                 | List virtualization                     | `LazyBeatCardStore`                              |
| --------------- | --------------------------------------- | ------------------------------------------------ |
| Job             | Only **mount** ~visible + overscan rows | Show **skeleton until cover + waveform settled** |
| Off-screen rows | **Not in the DOM**                      | N/A                                              |


A ternary “skeleton if not visible else card” is **wrong** here: off-screen cards are unmounted, not hidden. Skeleton = mounted but assets not ready.

Cart still uses `LazyBeatCardCart` + IntersectionObserver (cart is not virtualized).

---

## Caches (different magnitudes → different caps)

Do **not** LRU a whole beat card (title next to a 5 MB file).


| Store           | Payload                                              | Bound                                                                | Miss                                 |
| --------------- | ---------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| Catalog JSON    | ~250 B/beat (ids, titles, key, bpm, price, **URLs**) | **Page size** later (~100). Today: full list ~25 KB + optional peaks | Refetch list                         |
| Positions       | 8 B                                                  | **100–500**                                                          | Resume at 0:00                       |
| Peaks Y         | **~8 KB**                                            | **150** or ~2 MB byte budget                                         | Draw from API or (legacy) decode MP3 |
| Covers          | often **~50–300 KB** compressed                      | **32** object URLs (~5–10 MB)                                        | Refetch image                        |
| Playback MP3s Z | **~5.2 MB**                                          | **3** (~16 MB)                                                       | Refetch on play                      |


Titles/key/bpm are **not** an LRU; they live in the page of JSON.

---

## Draw vs play (the architecture)

1. `GET /api/beats?peaks=true` returns metadata + **peaks + duration** (and still **URL strings** for cover/MP3).
2. WaveSurfer: `load('', peaks, duration)` — **empty URL** so it does **not** `media.src = mp3` (that would download anyway).
3. Play: `fetch(mp3, { cache: 'no-store' })` → Blob LRU **Z=3** → `audio.src = blob:` on the **one** PlayerBar element.
4. Hostile scroll-all: tab grows by **KB of peaks**, not 500 MB of MP3s. Hostile play-all: RAM capped at Z; extra GETs (ops, not egress).

**JSONB vs `float4[]` in Postgres:** we store peaks as **JSONB** (2× ~1000 numbers) plus `**waveform_duration` REAL**. JSONB round-trips cleanly through `node-pg` and the HTTP API. `float4[][]` is slightly denser on disk but awkward as nested arrays in the driver; 8 KB of floats as JSONB is still tiny vs one MP3. Revisit binary `bytea` only at huge catalog scale.

`**?peaks=true`:** curl stays small by default. The store app always sets the flag. `GET /api/beats/:id` **includes** peaks (one row).

**Pagination (later):** `limit` + opaque `nextToken`, `total` if cheap, UI **“100 of 10576”** not a percent. Each page should include that page’s peaks (~100 × 8 KB). Do **not** paginate 95 beats because 760 KB of peaks “feels large”; paginate when the **list** is thousands of rows.

---

## WaveSurfer `load` (v7, verified in `wavesurfer.js`)


| Call                            | Fetcher MP3? | Sets `media.src`?            |
| ------------------------------- | ------------ | ---------------------------- |
| `load(mp3Url)`                  | Yes          | Yes                          |
| `load(mp3Url, peaks, duration)` | No           | **Yes — still feeds Chrome** |
| `load('', peaks, duration)`     | No           | **No**                       |


---

## Commands (peaks backfill)

After pulling this change, on a machine with **ffmpeg** and `server/.env` `DATABASE_URL`:

```bash
# 1. Apply migration (existing DBs). initializeDatabase does NOT run numbered migrations.
psql "$DATABASE_URL" -f server/src/db/migrations/004_waveform_peaks.sql

# 2. From server/: decode local MP3s, write peaks
npm run generate-peaks
```

Staging/production: run the same SQL on Railway Postgres, then generate from a checkout that has the MP3s, or extend the script to pull from R2 (not in this slice).

---

## Resume.md (honest bullets to polish)

- List-virtualized the store so only on-screen beat rows mount WaveSurfer/DOM (not 95 widgets).
- Stopped caching decoded PCM (~11 MiB/beat); draw from ~8 KB peak envelopes; tab RAM after browsing was dominated by Chrome holding preview MP3s (~5 MB each), not the JS heap (~40 MiB).
- Planned/shipped server-computed peaks + `load('', peaks)` so scrolling does not download preview audio; play fetches MP3s into a small Blob LRU.

Do not claim audio-buffer LRU or GB→MB without the snapshot numbers you actually measured.