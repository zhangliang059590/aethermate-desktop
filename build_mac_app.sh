#!/bin/zsh
set -euo pipefail

cd "$(dirname "$0")"
APP_NAME="AetherMate"
DIST_DIR="$PWD/dist"
APP_BUNDLE="$DIST_DIR/${APP_NAME}.app"
ELECTRON_SRC="$PWD/node_modules/electron/dist/Electron.app"

if [ ! -d "$ELECTRON_SRC" ]; then
  echo "Error: Electron.app not found at $ELECTRON_SRC. Run npm install first."
  exit 1
fi

echo "[1/5] Generating macOS .icns icon from FGO Morgan portrait..."
ICON_WORK=$(mktemp -d)
ICONSET="$ICON_WORK/${APP_NAME}.iconset"
mkdir -p "$ICONSET"

/usr/bin/python3 - "$ICON_WORK/base_1024.png" << 'EOF'
import sys
from PIL import Image, ImageDraw

out_path = sys.argv[1]
size = 1024
# Deep royal obsidian-indigo rounded-square macOS icon backdrop
bg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
mask = Image.new("L", (size, size), 0)
draw_m = ImageDraw.Draw(mask)
draw_m.rounded_rectangle([40, 40, size - 40, size - 40], radius=215, fill=255)

grad = Image.new("RGBA", (size, size), (20, 26, 46, 255))
dg = ImageDraw.Draw(grad)
for y in range(size):
    t = y / size
    r = int(20 + t * 18)
    g = int(28 + t * 34)
    b = int(52 + t * 68)
    dg.line([(0, y), (size, y)], fill=(r, g, b, 255))

# Composite Morgan portrait centered nicely inside the icon
portrait = Image.open("assets/morgan_fgo/stage2/body.png").convert("RGBA")
# Crop upper portrait around face & shoulders (faceX=371, faceY=159, size=256)
crop = portrait.crop((240, 60, 760, 580)).resize((880, 880), Image.LANCZOS)
grad.alpha_composite(crop, (72, 104))

# Subtle icy-cyan inner border ring
border = Image.new("RGBA", (size, size), (0, 0, 0, 0))
db = ImageDraw.Draw(border)
db.rounded_rectangle([42, 42, size - 42, size - 42], radius=213, outline=(120, 205, 255, 150), width=10)
grad.alpha_composite(border)

bg.paste(grad, (0, 0), mask)
bg.save(out_path)
EOF

for sz in 16 32 128 256 512; do
  sips -z $sz $sz "$ICON_WORK/base_1024.png" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -z $sz2 $sz2 "$ICON_WORK/base_1024.png" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
done
mkdir -p "$PWD/assets/icon"
iconutil -c icns "$ICONSET" -o "$PWD/assets/icon/${APP_NAME}.icns"
rm -rf "$ICON_WORK"

echo "[2/5] Assembling ${APP_NAME}.app bundle..."
rm -rf "$APP_BUNDLE"
mkdir -p "$DIST_DIR"
ditto "$ELECTRON_SRC" "$APP_BUNDLE"

# Rename main executable
mv "$APP_BUNDLE/Contents/MacOS/Electron" "$APP_BUNDLE/Contents/MacOS/$APP_NAME"
cp "$PWD/assets/icon/${APP_NAME}.icns" "$APP_BUNDLE/Contents/Resources/${APP_NAME}.icns"

echo "[3/5] Patching Info.plist (bundle ID, icon, Microphone TCC description)..."
PLIST="$APP_BUNDLE/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName $APP_NAME" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName $APP_NAME" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleExecutable $APP_NAME" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier com.aethermate.desktop" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleIconFile ${APP_NAME}.icns" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString 1.0.0" "$PLIST"
/usr/libexec/PlistBuddy -c "Delete :NSMicrophoneUsageDescription" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :NSMicrophoneUsageDescription string 'AetherMate 需要使用麦克风进行桌面实时语音对话。'" "$PLIST"
/usr/libexec/PlistBuddy -c "Delete :NSAppleEventsUsageDescription" "$PLIST" 2>/dev/null || true
/usr/libexec/PlistBuddy -c "Add :NSAppleEventsUsageDescription string 'AetherMate 需要检测前台应用以便智能切换办公陪伴状态。'" "$PLIST"

echo "[4/5] Copying application code and runtime assets..."
APP_RES="$APP_BUNDLE/Contents/Resources/app"
rm -rf "$APP_BUNDLE/Contents/Resources/default_app.asar"
mkdir -p "$APP_RES/node_modules" "$APP_RES/assets"

cp package.json main.js preload.js asr_worker.py tts_clone_worker.py "$APP_RES/"
ditto renderer "$APP_RES/renderer"

# Copy all production runtime node_modules (three, @pixiv/three-vrm, @google/genai + runtime deps; excludes electron binary)
node -e '
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const appRes = process.argv[1];
const lines = execSync("npm ls --omit=dev --parseable --all", { encoding: "utf8" }).trim().split("\n");
for (const src of lines.slice(1)) {
  if (!src || !fs.existsSync(src)) continue;
  const rel = path.relative(process.cwd(), src);
  if (!rel.startsWith("node_modules")) continue;
  const dst = path.join(appRes, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
}
' "$APP_RES"

# Copy runtime assets (excluding heavy raw build intermediates)
cp assets/morgan.png "$APP_RES/assets/" 2>/dev/null || true
cp assets/morgan_3d.vrm "$APP_RES/assets/" 2>/dev/null || true
cp assets/morgan_true3d.glb "$APP_RES/assets/" 2>/dev/null || true
ditto assets/morgan_fgo "$APP_RES/assets/morgan_fgo"
ditto assets/morgan_daily "$APP_RES/assets/morgan_daily"
ditto assets/morgan_voice "$APP_RES/assets/morgan_voice"
ditto assets/icon "$APP_RES/assets/icon"

echo "[5/5] Ad-hoc signing ${APP_NAME}.app and installing to /Applications..."
xattr -cr "$APP_BUNDLE"
codesign --force --deep --sign - "$APP_BUNDLE"

if [ -w "/Applications" ]; then
  rm -rf "/Applications/${APP_NAME}.app"
  ditto "$APP_BUNDLE" "/Applications/${APP_NAME}.app"
  echo "Installed to /Applications/${APP_NAME}.app"
else
  mkdir -p "$HOME/Applications"
  rm -rf "$HOME/Applications/${APP_NAME}.app"
  ditto "$APP_BUNDLE" "$HOME/Applications/${APP_NAME}.app"
  echo "Installed to $HOME/Applications/${APP_NAME}.app"
fi

echo "Done! Bundle size: $(du -sh "$APP_BUNDLE" | awk '{print $1}')"
