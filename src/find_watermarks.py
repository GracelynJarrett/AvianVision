"""
find_watermarks.py

Scans the Hugging Face bird dataset for images that may have watermarks, then
prints any suspect row numbers formatted for copy-paste into SKIPPED_IMAGE_ROWS
in api/main.py.

By default only the rows the API would actually serve are checked (photos 0-4
per species, roughly 2,625 images). To scan every row in the training split,
set SCAN_ALL_ROWS = True at the top of this file — expect several hours of
runtime with OCR, or 30-60 minutes with the heuristic only.

Setup (optional but recommended):
    Install tesseract for OCR-based detection, which is more accurate than the
    built-in heuristic:
        Windows: https://github.com/UB-Mannheim/tesseract/wiki
        Mac:     brew install tesseract
        Linux:   sudo apt install tesseract-ocr
    Then:
        pip install pytesseract

Usage (run from the project root):
    python src/find_watermarks.py
"""

# ---- Settings ----------------------------------------------------------------

# Set to True to scan every row in the training split instead of just the rows
# the API serves. Much slower, but finds watermarks on photos that are not
# currently shown in the dashboard.
SCAN_ALL_ROWS = False

# Keep this in sync with SKIPPED_IMAGE_ROWS in api/main.py so the script does
# not waste time re-checking rows that are already flagged.
ALREADY_SKIPPED = {
    252,  # ABBOTTS BOOBY photo 3, watermark
    253,
}

# Skip any species that has fewer total training images than this number.
# The dataset is balanced at around 160 images per species, so this mostly
# guards against edge cases. Set to 0 to disable the filter.
MIN_SPECIES_IMAGES = 10

# If this many or more of a species' served photos (0-4) are flagged, all
# of its flags are removed before printing. Having the majority of photos
# flagged means the whole bird is probably pale or white, not watermarked.
WHITE_BIRD_FLAG_THRESHOLD = 2

# Minimum fraction of the center crop that must look like a text overlay
# (near-gray, medium-bright pixels) before the center-vs-edge comparison runs.src/find_watermarks.py
# Only applies when tesseract is NOT installed.
CENTER_GRAY_THRESHOLD = 0.20

# How much more gray the center must be compared to the edges before the image
# is flagged. A stock watermark typically creates a gap of 0.20 or more.
# A uniformly white bird (Snowy Owl, Ivory Gull) will have a gap close to zero
# because it is pale everywhere, not just in the center.
CENTER_EDGE_GAP = 0.15

# ------------------------------------------------------------------------------

# Standard Library
import sys
import os
from collections import Counter

# Make sure src/ imports work when the script is run from the project root.
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

# Third-Party Libraries
import numpy as np
from datasets import load_dataset, load_dataset_builder

# Project Files
from src.preprocessing import build_label_remap
from src.species_classifier.test_predict import load_class_names

# Try to import pytesseract AND confirm the tesseract binary is actually
# accessible. get_tesseract_version() calls the binary directly, so it
# raises if tesseract.exe is missing even when the Python package is installed.
try:
    import pytesseract
    pytesseract.get_tesseract_version()
    USE_OCR = True
except Exception:
    USE_OCR = False


# ---- Watermark detection -----------------------------------------------------

def has_watermark_ocr(image):
    """Uses tesseract OCR to check whether an image contains text.

    Runs OCR on the full image and again on just the center horizontal strip,
    because stock photo watermarks are often placed in the middle of the frame.
    Returns True if any text is detected, which is a strong sign of a watermark."""

    # Page-segmentation mode 11 = find text anywhere, with no layout assumptions.
    cfg = "--psm 11"

    # Check the full image first.
    full_text = pytesseract.image_to_string(image, config=cfg).strip()
    if full_text:
        return True

    # Also check the center strip in case the full-image pass missed it.
    w, h = image.size
    center_strip = image.crop((0, h // 3, w, 2 * h // 3))
    strip_text = pytesseract.image_to_string(center_strip, config=cfg).strip()
    return bool(strip_text)


def has_watermark_heuristic(image):
    """Uses pixel analysis to guess whether an image has a watermark.

    Stock photo watermarks sit in the CENTER of an otherwise colorful photo as
    semi-transparent gray text. This check measures how much more gray the
    center is compared to the four edges. A uniformly pale bird like a Snowy
    Owl or Ivory Gull will be near-gray everywhere, so the center-vs-edge gap
    stays small and the image is not flagged. A watermark overlay makes the
    center significantly grayer than the edges, which is what we flag.

    Returns True if the center looks meaningfully more like a text overlay
    than the edges do."""

    w, h = image.size

    # Crop the center and four thin edge strips.
    # The center covers the middle third in both directions.
    # Each edge strip is the outer fifth of that side.
    center = image.crop((w // 4, h // 3,  3 * w // 4, 2 * h // 3))
    top    = image.crop((0,          0,          w,          h // 5))
    bottom = image.crop((0,          4 * h // 5, w,          h))
    left   = image.crop((0,          0,          w // 5,     h))
    right  = image.crop((4 * w // 5, 0,          w,          h))

    def gray_pixel_ratio(crop):
        """Returns the fraction of pixels in a crop that look like a text
        overlay: near-gray (R, G, B within 30 of each other) and medium-
        bright (between 140 and 240), which is the typical look of semi-
        transparent white or gray watermark text."""

        # Convert to a float array so the spread and brightness math is clean.
        arr = np.array(crop.convert("RGB"), dtype=np.float32)

        # Color spread: how different are R, G, B from each other?
        # A small spread means the pixel is close to gray.
        color_spread = arr.max(axis=2) - arr.min(axis=2)

        # Brightness: average of R, G, B.
        brightness = arr.mean(axis=2)

        # Count pixels that are near-gray AND medium-bright.
        is_overlay = (color_spread < 30) & (brightness > 140) & (brightness < 240)
        return float(is_overlay.mean())

    # Measure the gray-pixel ratio for the center and each edge strip.
    center_ratio = gray_pixel_ratio(center)
    edge_ratio = (
        gray_pixel_ratio(top) +
        gray_pixel_ratio(bottom) +
        gray_pixel_ratio(left) +
        gray_pixel_ratio(right)
    ) / 4

    # Flag the image only when BOTH conditions are true:
    #   1. The center has enough gray pixels on its own (absolute check).
    #   2. The center is significantly more gray than the edges (relative check).
    # Requiring both together means white birds (pale everywhere) and colorful
    # birds with pale sky backgrounds are not flagged.
    gap = center_ratio - edge_ratio
    return center_ratio > CENTER_GRAY_THRESHOLD and gap > CENTER_EDGE_GAP


def check_image(image):
    """Runs the best available watermark check on one PIL image.

    Uses OCR if tesseract is installed, otherwise falls back to the pixel
    heuristic. Returns True if a watermark was likely detected."""

    if USE_OCR:
        return has_watermark_ocr(image)
    return has_watermark_heuristic(image)


# ---- Row selection -----------------------------------------------------------

def build_row_index(dataset, old_to_new):
    """Walks the training split label column and builds a lookup table.

    Returns a dict mapping merged label ID (0-524) to a list of every row index
    for that species, in dataset order. No images are loaded — only label values."""

    # Walk every label value in the training split.
    # Only the integer label column is read; image data is not loaded here.
    index = {}
    for row_idx, raw_label_id in enumerate(dataset["label"]):
        merged_id = old_to_new[raw_label_id]
        index.setdefault(merged_id, []).append(row_idx)
    return index


def get_served_rows(id_to_row):
    """Works out which dataset row numbers the API would serve for each species.

    Replicates the photo-selection logic from the /bird/{species_label}/image
    endpoint in api/main.py:
        photo 0 = rows[0]  (the main photo, always the same)
        photo 1-4 = evenly spread picks from rows[1:], skipping already-flagged rows

    Returns a dict mapping row_index -> (merged_id, photo_number) for every
    row that could ever be returned by the API."""

    served = {}

    for merged_id, rows in id_to_row.items():

        # Photo 0 is always the first row for this species.
        served[rows[0]] = (merged_id, 0)

        # Photos 1-4 use the spread-pick logic — same math as api/main.py.
        other_rows = [r for r in rows[1:] if r not in ALREADY_SKIPPED]
        step = max(len(other_rows) // 4, 1)

        for photo_num in range(1, 5):
            position = (photo_num - 1) * step
            if position < len(other_rows):
                row_idx = other_rows[position]
                served[row_idx] = (merged_id, photo_num)

    return served


# ---- Main --------------------------------------------------------------------

def main():
    """Loads the dataset, identifies which rows to scan, checks each for
    watermarks, and prints any flagged row numbers ready to paste into main.py."""

    # Print which detection method will be used so the user knows what to expect.
    if USE_OCR:
        print("[info] tesseract found — using OCR-based watermark detection (more accurate).")
    else:
        print("[info] tesseract not found — using pixel-heuristic detection (approximate).")
        print("[info] For better results, install tesseract and pip install pytesseract.")
    print()

    # Load the dataset schema only — no images yet.
    print("Loading dataset schema...")
    builder = load_dataset_builder(
        "yashikota/birds-525-species-image-classification"
    )
    raw_names = builder.info.features["label"].names
    old_to_new, _ = build_label_remap(raw_names)

    # Load the full training split. Uses the Arrow cache if already on disk,
    # so this is fast if the dataset was already downloaded during training.
    print("Loading training split (uses local cache if available)...")
    dataset = load_dataset(
        "yashikota/birds-525-species-image-classification",
        split="train"
    )

    # Build the label-to-rows index.
    print("Building row index...")
    id_to_row = build_row_index(dataset, old_to_new)

    # Build a quick lookup from merged label ID to total image count so the
    # scan loop can skip species that have too few images in the dataset.
    species_image_counts = {mid: len(rows) for mid, rows in id_to_row.items()}

    # Load the 525 species names so flag messages are readable.
    class_names = load_class_names()

    # Decide which rows to scan.
    if SCAN_ALL_ROWS:
        # Every row in the training split, as (row_idx, merged_id, photo_num).
        # photo_num is set to -1 for rows that are not part of the served set.
        print("SCAN_ALL_ROWS is True — scanning all rows in the training split.")
        served = get_served_rows(id_to_row)
        rows_to_scan = []
        for row_idx, raw_label_id in enumerate(dataset["label"]):
            merged_id = old_to_new[raw_label_id]
            photo_num = served.get(row_idx, (None, -1))[1]
            rows_to_scan.append((row_idx, merged_id, photo_num))
    else:
        # Only the rows the API would serve (photos 0-4 per species).
        served = get_served_rows(id_to_row)
        rows_to_scan = [
            (row_idx, merged_id, photo_num)
            for row_idx, (merged_id, photo_num) in sorted(served.items())
        ]

    total = len(rows_to_scan)
    print(f"\nScanning {total} images...")
    print("-" * 60)

    flagged = []  # list of (row_idx, species_name, photo_num)

    for i, (row_idx, merged_id, photo_num) in enumerate(rows_to_scan):

        # Progress update every 50 images so the user can see it is running.
        if i % 50 == 0:
            pct = int(100 * i / total)
            print(f"  [{i}/{total}  {pct}%]  scanning row {row_idx}...", end="\r")

        # Skip rows that are already in ALREADY_SKIPPED.
        if row_idx in ALREADY_SKIPPED:
            continue

        # Skip species that have too few images in the training split.
        if species_image_counts.get(merged_id, 0) <= MIN_SPECIES_IMAGES:
            continue

        # Load only this one image — the HF library reads just that Arrow record.
        image = dataset[row_idx]["image"]

        # Run the watermark check.
        if check_image(image):
            species_name = (
                class_names[merged_id]
                if merged_id < len(class_names)
                else f"merged_id={merged_id}"
            )
            photo_label = f"photo {photo_num}" if photo_num >= 0 else "not a served photo"
            flagged.append((row_idx, species_name, photo_label))
            # Print immediately so the user sees finds as they happen.
            print(f"  [FLAGGED]  row {row_idx:>6}  {species_name}  ({photo_label})          ")

    # Clear the progress line before printing the summary.
    print(" " * 70)

    # Remove all flags for any species where most of its served photos were
    # flagged — that many flags on one species almost always means the bird
    # itself is pale or white, not that individual photos have watermarks.
    flag_counts = Counter(species_name for _, species_name, _ in flagged)
    suppressed = {sp for sp, count in flag_counts.items() if count >= WHITE_BIRD_FLAG_THRESHOLD}
    if suppressed:
        print(f"\n[filter] Suppressed {len(suppressed)} likely-white species "
              f"({WHITE_BIRD_FLAG_THRESHOLD}+ photos flagged each):")
        for sp in sorted(suppressed):
            print(f"           {sp}  ({flag_counts[sp]} photos)")
    flagged = [item for item in flagged if item[1] not in suppressed]

    print()
    print("=" * 60)
    print(f"Scan complete.  {len(flagged)} row(s) flagged out of {total} checked.")
    print()

    if flagged:
        print("Review the flagged rows in the browser (open the bird page and")
        print("check each photo number listed below). If a row really has a")
        print("watermark, copy the lines below into SKIPPED_IMAGE_ROWS in")
        print("api/main.py.\n")
        print("    # paste inside SKIPPED_IMAGE_ROWS = { ... }")
        for row_idx, species_name, photo_label in flagged:
            print(f"    {row_idx},  # {species_name} {photo_label} — possible watermark")
    else:
        print("No watermarks detected.")
        if not USE_OCR:
            print()
            print("Note: the heuristic method can miss text watermarks. For a")
            print("more thorough check, install tesseract and re-run.")


if __name__ == "__main__":
    main()
