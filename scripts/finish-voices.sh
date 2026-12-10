#!/usr/bin/env bash
# Friday 11 Dec, after 13:30 IST (Gemini free-tier daily reset = midnight Pacific):
# record the 2 missing assistant clips, prune stale audio, test, commit, push.
#
#   pnpm tts:finish            # from the branch you deploy (main after the Friday merge)
#
# Safe to re-run: prewarm skips files that exist, prune refuses while anything is missing,
# nothing is committed unless every phrase has a clip and the audio tests pass.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1/5 what is missing"
pnpm -s tts:prewarm:dry | tail -n 1

echo "== 2/5 record missing clips (gemini-2.5-flash follows the voice direction)"
if ! GEMINI_TTS_MODEL="${GEMINI_TTS_MODEL:-gemini-2.5-flash-preview-tts}" pnpm -s tts:prewarm; then
  echo "Some clips failed (quota or network). Nothing pruned or committed. Re-run later." >&2
  exit 1
fi

echo "== 3/5 prune stale clips (old voices / old wording)"
pnpm -s tts:prune

echo "== 4/5 audio tests"
pnpm -s vitest run lib/audio

echo "== 5/5 commit + push"
git add public/audio
if git diff --cached --quiet; then
  echo "Nothing new to commit."
else
  git commit -q -m "chore(tts): record the closing assistant lines, prune stale clips

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
fi
branch="$(git rev-parse --abbrev-ref HEAD)"
git push -q origin "$branch"
echo "Pushed $branch @ $(git rev-parse --short HEAD)."
if [ "$branch" = "main" ]; then
  echo "Vercel builds production from main. Check: https://parchiflow.vercel.app"
else
  echo "Not on main: merge to main (or run 'vercel deploy --prod') to update production."
fi
