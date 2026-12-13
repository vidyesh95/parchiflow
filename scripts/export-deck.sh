#!/usr/bin/env bash
# Export the /deck route to docs/ParchiFlow-Deck.pdf using headless Chrome.
# Requires the app to be running (pnpm dev or pnpm start) on $PORT (default 3000).
set -euo pipefail

cd "$(dirname "$0")/.."

PORT="${PORT:-3000}"
OUT="docs/ParchiFlow-Deck.pdf"
MAC_CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

if [ -x "$MAC_CHROME" ]; then
  CHROME="$MAC_CHROME"
elif command -v google-chrome >/dev/null 2>&1; then
  CHROME="$(command -v google-chrome)"
elif command -v chromium >/dev/null 2>&1; then
  CHROME="$(command -v chromium)"
else
  echo "No Chrome/Chromium found." >&2
  exit 1
fi

mkdir -p docs
rm -f "$OUT"

"$CHROME" --headless=new --disable-gpu --no-pdf-header-footer \
  --virtual-time-budget=15000 \
  --print-to-pdf="$OUT" "http://localhost:${PORT}/deck" >/dev/null 2>&1

[ -f "$OUT" ] || { echo "PDF was not created." >&2; exit 1; }

BYTES=$(wc -c < "$OUT" | tr -d ' ')
echo "File:  $OUT"
echo "Size:  $BYTES bytes ($(( BYTES / 1024 )) KB)"

PAGES=""
if command -v pdfinfo >/dev/null 2>&1; then
  PAGES="$(pdfinfo "$OUT" | awk '/^Pages:/ {print $2}')"
elif command -v mdls >/dev/null 2>&1; then
  PAGES="$(mdls -raw -name kMDItemNumberOfPages "$OUT" 2>/dev/null || true)"
fi
# mdls prints "(null)" until Spotlight indexes the file; count page objects instead.
if [ -z "$PAGES" ] || [ "$PAGES" = "(null)" ] || [ "$PAGES" = "0" ]; then
  PAGES="$(python3 -c 'import re,sys; print(len(re.findall(rb"/Type\s*/Page[^s]", open(sys.argv[1],"rb").read())))' "$OUT")"
fi
echo "Pages: $PAGES"

echo "Converting PDF to PowerPoint..."
uv run --with python-pptx --with pymupdf scripts/export-pptx.py "$OUT" "docs/ParchiFlow-Deck.pptx"
