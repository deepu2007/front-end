#!/usr/bin/env bash
# Fails if the repo tracks files that do not belong in a code repository (audit F-03 / F-41): archives, build output,
# dependencies, backup config files, real .env files, editor junk. Run in CI; also fine to run by hand.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

BAD=$(git ls-files | grep -E \
  '\.(zip|gz|tar)$|(^|/)[^/]*\.backup[^/]*$|(^|/)\.DS_Store$|(^|/)__pycache__/|\.pyc$|^(node_modules|build)/|(^|/)\.env(\.(local|development|production|test))?$' || true)

# Anything over 2 MB needs a reason; add it here with a comment if it really belongs.
# docs/walkthrough: product walkthrough decks and PDFs.
ALLOW_LARGE='^docs/walkthrough/'
BIG=$(git ls-files -z | xargs -0 -I{} sh -c 'f="$1"; [ -f "$f" ] && [ "$(wc -c < "$f")" -gt 2097152 ] && echo "$f"' _ {} | grep -vE "$ALLOW_LARGE" || true)

STATUS=0
if [ -n "$BAD" ]; then echo "Files that do not belong in the repo:"; echo "$BAD" | sed 's/^/  /'; STATUS=1; fi
if [ -n "$BIG" ]; then echo "Files over 2 MB:"; echo "$BIG" | sed 's/^/  /'; STATUS=1; fi
[ "$STATUS" = 0 ] && echo "Repo hygiene: OK"
exit $STATUS
