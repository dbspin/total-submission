#!/usr/bin/env bash
#
# Builds "Total Submission.app": a self-contained, double-clickable Mac app.
#
#   dist/Total Submission.app      the app (drag it to /Applications)
#   dist/Total-Submission-<version>-<arch>.dmg   the same app in a disk image
#
# The app carries its own copy of Node and the production server, so the Mac it
# runs on needs nothing installed. Opening it starts the server and shows the
# app in its own window (with a Dock icon and a menu-bar item); quitting it
# stops the server. Data lives where the old installer kept it:
# ~/Library/Application Support/Total Submission/data.
#
# Building needs Node 20+, npm, curl and the Xcode Command Line Tools. The app
# is built for this Mac's architecture (arm64 or x86_64).
#
# Signing: by default the app is signed ad hoc, which is enough to run on the
# Mac that built it. To sign for other Macs, set SIGN_IDENTITY to a
# "Developer ID Application: …" identity in your keychain; to notarize too, set
# NOTARY_PROFILE to a profile saved with `xcrun notarytool store-credentials`.
set -euo pipefail

APP_NAME="Total Submission"
BUNDLE_ID="ie.totalsubmission.app"
EXEC_NAME="TotalSubmission"
MIN_MACOS="13.5"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/dist"
CACHE="$ROOT/build/cache"
APP="$DIST/$APP_NAME.app"
CONTENTS="$APP/Contents"
RESOURCES="$CONTENTS/Resources"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "This builds a Mac app and must run on macOS." >&2
  exit 1
fi
for tool in node npm curl swiftc codesign hdiutil; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "$tool not found. Needs Node 20+ and the Xcode Command Line Tools (xcode-select --install)." >&2
    exit 1
  fi
done

ARCH="$(uname -m)"                       # arm64 | x86_64
case "$ARCH" in
  arm64)  NODE_ARCH="arm64" ;;
  x86_64) NODE_ARCH="x64" ;;
  *) echo "Unsupported architecture: $ARCH" >&2; exit 1 ;;
esac

# The embedded Node must be the same version that builds the native modules
# (better-sqlite3), or they will refuse to load.
NODE_VERSION="$(node -v)"
VERSION="$(node -p "require('$ROOT/package.json').version")"
# Builds are numbered; the in-app updater installs a release whose number is
# higher than its own. GitHub sets the number; a local build is 0, so the
# first published release always replaces it.
BUILD_NUMBER="${BUILD_NUMBER:-0}"
# Where the updater looks for releases (owner/name on GitHub).
UPDATE_REPO="${UPDATE_REPO:-${GITHUB_REPOSITORY:-dbspin/total-submission}}"
SIGN_IDENTITY="${SIGN_IDENTITY:--}"

cd "$ROOT"
# Start from an empty dist: an earlier build's app in there gets type-checked
# (and could end up inside the new one). The Node download in build/cache is
# kept, but next.config.ts keeps it out of the app.
rm -rf "$DIST" .next

echo "→ Installing dependencies"
npm ci --no-audit --no-fund >/dev/null

echo "→ Building production server"
npm run build >/dev/null

echo "→ Fetching Node $NODE_VERSION ($NODE_ARCH)"
mkdir -p "$CACHE"
NODE_DIST="node-$NODE_VERSION-darwin-$NODE_ARCH"
NODE_TARBALL="$CACHE/$NODE_DIST.tar.gz"
if [ ! -f "$CACHE/$NODE_DIST/bin/node" ]; then
  base="https://nodejs.org/dist/$NODE_VERSION"
  curl -fsSL "$base/$NODE_DIST.tar.gz" -o "$NODE_TARBALL"
  expected="$(curl -fsSL "$base/SHASUMS256.txt" | awk -v f="$NODE_DIST.tar.gz" '$2 == f { print $1 }')"
  actual="$(shasum -a 256 "$NODE_TARBALL" | awk '{ print $1 }')"
  if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
    echo "Checksum mismatch for $NODE_DIST.tar.gz" >&2
    rm -f "$NODE_TARBALL"
    exit 1
  fi
  tar -xzf "$NODE_TARBALL" -C "$CACHE"
  rm -f "$NODE_TARBALL"
fi

echo "→ Assembling $APP_NAME.app"
rm -rf "$APP"
mkdir -p "$CONTENTS/MacOS" "$RESOURCES/app"

cp "$CACHE/$NODE_DIST/bin/node" "$RESOURCES/node"
cp "$CACHE/$NODE_DIST/LICENSE" "$RESOURCES/node-LICENSE"
# Licence and third-party notices travel with the app (the LGPL libvips notice needs this).
cp "$ROOT/LICENSE" "$RESOURCES/LICENSE"
node "$ROOT/scripts/generate-third-party-notices.mjs" "$RESOURCES/THIRD-PARTY-NOTICES.md" >/dev/null

cp -R "$ROOT/.next/standalone/." "$RESOURCES/app/"
mkdir -p "$RESOURCES/app/.next"
cp -R "$ROOT/.next/static" "$RESOURCES/app/.next/static"
if [ -d "$ROOT/public" ]; then
  cp -R "$ROOT/public" "$RESOURCES/app/public"
fi
# Direct sync (hyperswarm) loads prebuilt native code by a run-time lookup that
# the build's file tracing cannot see, so copy this Mac's prebuilds in by hand.
# Only the one architecture: the other platforms' files are dead weight and
# would be signed for nothing.
for pkg in udx-native sodium-native; do
  src="$ROOT/node_modules/$pkg/prebuilds/darwin-$NODE_ARCH"
  if [ ! -d "$src" ]; then
    echo "Missing $pkg prebuild for darwin-$NODE_ARCH" >&2
    exit 1
  fi
  mkdir -p "$RESOURCES/app/node_modules/$pkg/prebuilds"
  cp -R "$src" "$RESOURCES/app/node_modules/$pkg/prebuilds/"
done
# Migrations are read from disk at startup; make sure they are there even if
# the build's file tracing ever stops picking them up.
rm -rf "$RESOURCES/app/drizzle"
cp -R "$ROOT/drizzle" "$RESOURCES/app/drizzle"
# Never ship a development database or secrets.
rm -rf "$RESOURCES/app/data" "$RESOURCES/app/.env" "$RESOURCES/app/.env.local"

swiftc -O \
  -target "$ARCH-apple-macos$MIN_MACOS" \
  -o "$CONTENTS/MacOS/$EXEC_NAME" \
  "$ROOT/launcher/MenuBar.swift" \
  -framework AppKit -framework ServiceManagement -framework WebKit

# App icon, from launcher/AppIcon.png (1024 × 1024).
ICONSET="$ROOT/build/AppIcon.iconset"
rm -rf "$ICONSET"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z $size $size "$ROOT/launcher/AppIcon.png" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z $double $double "$ROOT/launcher/AppIcon.png" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$RESOURCES/AppIcon.icns"
rm -rf "$ICONSET"

cat > "$CONTENTS/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleExecutable</key><string>$EXEC_NAME</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$BUILD_NUMBER</string>
  <key>TSUpdateRepository</key><string>$UPDATE_REPO</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>LSMinimumSystemVersion</key><string>$MIN_MACOS</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>Total Submission</string>
  <key>CFBundleDocumentTypes</key>
  <array><dict>
    <key>CFBundleTypeName</key><string>Total Submission update</string>
    <key>CFBundleTypeRole</key><string>Editor</string>
    <key>LSHandlerRank</key><string>Owner</string>
    <key>LSItemContentTypes</key><array><string>$BUNDLE_ID.update</string></array>
  </dict></array>
  <key>UTExportedTypeDeclarations</key>
  <array><dict>
    <key>UTTypeIdentifier</key><string>$BUNDLE_ID.update</string>
    <key>UTTypeDescription</key><string>Total Submission update</string>
    <key>UTTypeConformsTo</key><array><string>public.data</string></array>
    <key>UTTypeTagSpecification</key>
    <dict><key>public.filename-extension</key><array><string>tsshare</string></array></dict>
  </dict></array>
</dict>
</plist>
PLIST

echo "→ Signing ($([ "$SIGN_IDENTITY" = "-" ] && echo "ad hoc" || echo "$SIGN_IDENTITY"))"
SIGN_ARGS=(--force --sign "$SIGN_IDENTITY")
if [ "$SIGN_IDENTITY" != "-" ]; then
  # Notarization needs the hardened runtime and a secure timestamp. Node's JIT
  # needs these entitlements under the hardened runtime.
  ENTITLEMENTS="$ROOT/build/node.entitlements"
  cat > "$ENTITLEMENTS" <<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
  <key>com.apple.security.cs.disable-library-validation</key><true/>
</dict>
</plist>
XML
  SIGN_ARGS+=(--options runtime --timestamp --entitlements "$ENTITLEMENTS")
fi

# Native code inside Resources (better-sqlite3, sharp's libvips) is signed
# first, then the app as a whole. Node arrives signed by the Node project;
# it is only re-signed for a Developer ID build, which notarization needs.
while IFS= read -r -d '' file; do
  if [ "$SIGN_IDENTITY" = "-" ] && [ "$file" = "$RESOURCES/node" ]; then
    continue
  fi
  if file -b "$file" | grep -q "Mach-O"; then
    codesign "${SIGN_ARGS[@]}" "$file"
  fi
done < <(find "$RESOURCES" -type f \( -name "*.node" -o -name "*.dylib" -o -name "node" \) -print0)
codesign "${SIGN_ARGS[@]}" "$APP"
codesign --verify --strict "$APP"

echo "→ Checking the bundled server starts"
CHECK_DIR="$(mktemp -d)"
CHECK_PORT=4399
# Run a copy: the server writes a page cache next to itself, and a file added
# inside the signed app breaks its signature (build 34 shipped like that).
cp -R "$APP" "$CHECK_DIR/check.app"
CHECK_RES="$CHECK_DIR/check.app/Contents/Resources"
(
  cd "$CHECK_RES/app"
  PORT=$CHECK_PORT HOSTNAME=127.0.0.1 NODE_ENV=production TOTAL_SUBMISSION_DATA_DIR="$CHECK_DIR/data" \
    exec "$CHECK_RES/node" server.js >"$CHECK_DIR/server.log" 2>&1
) &
CHECK_PID=$!
ok=""
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$CHECK_PORT/api/health" 2>/dev/null | grep -q '"healthy":true'; then
    ok=1
    break
  fi
  sleep 1
done
# A healthy /api/health isn't enough: build 33 passed it while every page
# failed on a module left out of the bundle. Load the home page too, and fail
# on any module the server couldn't find.
if [ -n "$ok" ]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$CHECK_PORT/" || echo 000)"
  if [ "$code" -ge 400 ] || [ "$code" = "000" ] || grep -q "Cannot find module" "$CHECK_DIR/server.log"; then
    echo "The home page failed to load (HTTP $code)." >&2
    ok=""
  fi
fi
kill "$CHECK_PID" 2>/dev/null || true
wait "$CHECK_PID" 2>/dev/null || true
if [ -z "$ok" ]; then
  echo "The bundled server did not start:" >&2
  cat "$CHECK_DIR/server.log" >&2
  rm -rf "$CHECK_DIR"
  exit 1
fi
rm -rf "$CHECK_DIR"
# The updater refuses an app that fails this, so never publish one.
codesign --verify --deep --strict "$APP"

echo "→ Making update archive"
# The in-app updater downloads this zip, not the disk image.
ZIP="$DIST/Total-Submission-$ARCH.zip"
rm -f "$ZIP"
ditto -c -k --keepParent "$APP" "$ZIP"

echo "→ Making disk image"
DMG="$DIST/Total-Submission-$VERSION-$ARCH.dmg"
STAGE="$(mktemp -d)"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
cp "$ROOT/DISCLAIMER.txt" "$STAGE/Read me first - status and disclaimer.txt"
rm -f "$DMG"
hdiutil create -quiet -volname "$APP_NAME" -srcfolder "$STAGE" -format UDZO -ov "$DMG"
rm -rf "$STAGE"
if [ "$SIGN_IDENTITY" != "-" ]; then
  codesign --force --sign "$SIGN_IDENTITY" --timestamp "$DMG"
fi

if [ -n "${NOTARY_PROFILE:-}" ]; then
  echo "→ Notarizing"
  xcrun notarytool submit "$DMG" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DMG"
fi

echo "✓ Built"
echo "  App:  $APP"
echo "  DMG:  $DMG"
echo "  Zip:  $ZIP (build $BUILD_NUMBER)"
du -sh "$APP" | awk '{ print "  Size: " $1 }'
