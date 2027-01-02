#!/usr/bin/env python3
"""
Build store-sized covers next to the originals.

Source:  server/public/assets/images/covers/
Dest:    server/public/assets/images/covers_cardfit/

Cards display at 80–144 CSS px (retina ~160–432 px). We cap the long edge at
512 px and keep aspect ratio (no crop). CSS object-cover still fills the square.

Requires: pip install pillow

  python3 server/scripts/make-covers-cardfit.py
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print("Install Pillow:  python3 -m pip install pillow", file=sys.stderr)
    sys.exit(1)

MAX_EDGE = 512
WEBP_QUALITY = 80
REPO_ROOT = Path(__file__).resolve().parents[2]
SRC = REPO_ROOT / "server/public/assets/images/covers"
DST = REPO_ROOT / "server/public/assets/images/covers_cardfit"


def fit_long_edge(im: Image.Image) -> Image.Image:
    w, h = im.size
    long_edge = max(w, h)
    if long_edge <= MAX_EDGE:
        return im
    scale = MAX_EDGE / long_edge
    new_size = (max(1, round(w * scale)), max(1, round(h * scale)))
    return im.resize(new_size, Image.Resampling.LANCZOS)


def main() -> None:
    if not SRC.is_dir():
        print(f"Missing source folder: {SRC}", file=sys.stderr)
        sys.exit(1)

    DST.mkdir(parents=True, exist_ok=True)
    files = [
        p
        for p in SRC.iterdir()
        if p.is_file() and p.suffix.lower() in {".webp", ".jpg", ".jpeg", ".png"}
    ]
    if not files:
        print(f"No images in {SRC}", file=sys.stderr)
        sys.exit(1)

    ok = 0
    skipped = 0
    failed = 0
    bytes_in = 0
    bytes_out = 0

    for src_path in sorted(files):
        dest_path = DST / (src_path.stem + ".webp")
        bytes_in += src_path.stat().st_size
        try:
            with Image.open(src_path) as im:
                im = im.convert("RGB")
                out = fit_long_edge(im)
                out.save(dest_path, "WEBP", quality=WEBP_QUALITY, method=6)
            bytes_out += dest_path.stat().st_size
            ok += 1
        except Exception as e:
            shutil.copy2(src_path, DST / src_path.name)
            failed += 1
            print(f"FAIL {src_path.name}: {e} (copied original)", file=sys.stderr)

    extra = [p for p in DST.iterdir() if p.is_file() and p.suffix.lower() == ".webp"]
    skipped = max(0, len(extra) - ok)

    def mb(n: int) -> str:
        return f"{n / (1024 * 1024):.2f} MiB"

    print(f"Wrote {ok} WebP files to {DST}")
    print(f"Source bytes {mb(bytes_in)} → dest bytes {mb(bytes_out)}")
    if failed:
        print(f"failed={failed} (originals copied)")
        sys.exit(1)


if __name__ == "__main__":
    main()
