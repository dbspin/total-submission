#!/usr/bin/env bash
#
# Builds the Mac app on this Mac and publishes it as the next GitHub release,
# which the app's built-in updater then installs. Uses no GitHub Actions
# minutes.
#
#   npm run release:mac
#
# What it does:
#   1. Checks that this copy is on master, has no uncommitted changes and
#      matches GitHub's master, so the release is exactly what was merged.
#   2. Picks the next build number: one more than the highest build-<N> release.
#   3. Builds "Total Submission.app" for Apple Silicon (scripts/build-macos-app.sh).
#   4. Publishes release build-<N> with the .zip (for the updater) and the .dmg.
#
# Needs: an Apple Silicon Mac, Node 20+, the Xcode Command Line Tools, and the
# GitHub CLI signed in once:  brew install gh && gh auth login
#
# Options (environment variables):
#   DRY_RUN=1    test build: skip the master check and don't publish
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

die() { echo "✗ $*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || die "This must run on a Mac."
[ "$(uname -m)" = "arm64" ] || die "Releases are Apple Silicon only; this Mac is $(uname -m)."
command -v gh >/dev/null 2>&1 || die "The GitHub CLI is missing. Install it with: brew install gh   then sign in with: gh auth login"
gh auth status >/dev/null 2>&1 || die "The GitHub CLI isn't signed in. Run: gh auth login"

REPO="${UPDATE_REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"

echo "→ Checking this copy matches GitHub's master"
git fetch --quiet origin master
SHA="$(git rev-parse HEAD)"
if [ -z "${DRY_RUN:-}" ]; then
  [ "$(git rev-parse --abbrev-ref HEAD)" = "master" ] \
    || die "Switch to master first (in GitHub Desktop: Current branch → master)."
  [ -z "$(git status --porcelain --untracked-files=no)" ] \
    || die "There are uncommitted changes. Commit or discard them first."
  [ "$SHA" = "$(git rev-parse origin/master)" ] \
    || die "This copy isn't the same as GitHub's master. Pull (or push) first, e.g. 'Fetch origin' then 'Pull origin' in GitHub Desktop."
fi

echo "→ Picking the build number"
LAST="$(gh api "repos/$REPO/releases?per_page=100" --paginate --jq '.[].tag_name' \
  | sed -n 's/^build-\([0-9][0-9]*\)$/\1/p' | sort -n | tail -1)"
BUILD_NUMBER=$(( ${LAST:-0} + 1 ))
# Builds 1 to 40 were released from the old repository (now
# dbspin/total-submission-deprecated). Installed apps look for updates here and
# only install a higher number, so numbering carries on from 41.
FIRST_BUILD=41
[ "$BUILD_NUMBER" -ge "$FIRST_BUILD" ] || BUILD_NUMBER=$FIRST_BUILD
TAG="build-$BUILD_NUMBER"
echo "  Last release: build-${LAST:-none}. This one: $TAG"

BUILD_NUMBER="$BUILD_NUMBER" UPDATE_REPO="$REPO" bash scripts/build-macos-app.sh

VERSION="$(node -p "require('./package.json').version")"
ZIP="dist/Total-Submission-arm64.zip"
DMG="dist/Total-Submission-$VERSION-arm64.dmg"
[ -f "$ZIP" ] && [ -f "$DMG" ] || die "The build didn't produce $ZIP and $DMG."

if [ -n "${DRY_RUN:-}" ]; then
  echo "✓ Built $TAG (not published, DRY_RUN is set)"
  exit 0
fi

echo "→ Publishing $TAG"
NOTES="$(mktemp)"
{ git log -1 --format='%s%n%n%b' "$SHA"; printf '\nCommit %s · built locally on Apple Silicon\n' "${SHA:0:7}"
  printf '\n---\n\n'; cat DISCLAIMER.txt; } > "$NOTES"
gh release create "$TAG" "$ZIP" "$DMG" \
  --repo "$REPO" \
  --target "$SHA" \
  --title "Build $BUILD_NUMBER" \
  --notes-file "$NOTES" \
  --latest
rm -f "$NOTES"

echo "✓ Published $TAG. Apps will offer it within six hours, or straight away with 'Check for updates…'."
