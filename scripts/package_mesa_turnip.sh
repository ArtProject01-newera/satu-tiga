#!/usr/bin/env bash
set -euo pipefail

# Packages and strictly validates a genuinely compiled Mesa/Turnip Vulkan ICD driver
# (libvulkan_freedreno.so) into an atomic .tar.xz archive without stdout pipelines.
#
# Prevents `tar: stdout: write error` (exit code 2) caused by `tar -tJf ... | grep -q`
# closing stdout early under `set -euo pipefail`.

MESA_OUT=""
BUILD_DIR=""
STAGE_DIR=""
DIST_DIR=""
ABI=""
MESA_VERSION=""
READELF=""

usage() {
  cat >&2 <<'EOF'
Usage: package_mesa_turnip.sh \
  --mesa-out <dir> \
  --stage-dir <dir> \
  --dist-dir <dir> \
  --abi <arm64-v8a|armeabi-v7a> \
  --version <mesa-ref> \
  --readelf <llvm-readelf-path> \
  [--build-dir <dir>]
EOF
  exit 2
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --mesa-out) MESA_OUT="${2:-}"; shift 2 ;;
    --build-dir) BUILD_DIR="${2:-}"; shift 2 ;;
    --stage-dir) STAGE_DIR="${2:-}"; shift 2 ;;
    --dist-dir) DIST_DIR="${2:-}"; shift 2 ;;
    --abi) ABI="${2:-}"; shift 2 ;;
    --version) MESA_VERSION="${2:-}"; shift 2 ;;
    --readelf) READELF="${2:-}"; shift 2 ;;
    *) echo "ERROR: Unknown argument: $1" >&2; usage ;;
  esac
done

if [ -z "$MESA_OUT" ] || [ -z "$STAGE_DIR" ] || [ -z "$DIST_DIR" ] || [ -z "$ABI" ] || [ -z "$MESA_VERSION" ] || [ -z "$READELF" ]; then
  usage
fi

if [ "$ABI" != "arm64-v8a" ] && [ "$ABI" != "armeabi-v7a" ]; then
  echo "ERROR: Unsupported --abi '$ABI' (expected arm64-v8a or armeabi-v7a)" >&2
  exit 2
fi

if [ ! -x "$READELF" ]; then
  echo "ERROR: readelf tool is missing or not executable: $READELF" >&2
  exit 1
fi

if [ ! -d "$MESA_OUT" ]; then
  echo "ERROR: Mesa output directory does not exist: $MESA_OUT" >&2
  exit 1
fi

mkdir -p "$DIST_DIR"
WORK_TMP="$(mktemp -d "${TMPDIR:-/tmp}/nexora-mesa-pkg.XXXXXX")"
TMP_ARCHIVE=""

cleanup() {
  if [ -n "$TMP_ARCHIVE" ] && [ -f "$TMP_ARCHIVE" ]; then
    rm -f "$TMP_ARCHIVE"
  fi
  rm -rf "$WORK_TMP"
}
trap cleanup EXIT

REPORT_PATH="$DIST_DIR/mesa-turnip-build-report.txt"
DISK_REPORT="$WORK_TMP/disk-usage.txt"

{
  echo "=== Disk Space (df -h) ==="
  df -h "$MESA_OUT" "$DIST_DIR" "$WORK_TMP" || echo "WARNING: non-critical df -h diagnostic unavailable"
  echo ""
  echo "=== Inodes (df -i) ==="
  df -i "$MESA_OUT" "$DIST_DIR" "$WORK_TMP" || echo "WARNING: non-critical df -i diagnostic unavailable"
  echo ""
  echo "=== Directory Sizes (owned build/output dirs only; never scan /tmp) ==="
  for d in "$MESA_OUT" "$DIST_DIR" "$WORK_TMP" "$BUILD_DIR"; do
    if [ -n "$d" ] && [ -d "$d" ]; then
      du -sh "$d" || echo "WARNING: non-critical du diagnostic skipped for $d"
    fi
  done
} | tee "$DISK_REPORT"

# Check available space in destination directory (>= 256 MB recommended for safe staging + xz)
AVAIL_KB="$(df -Pk "$DIST_DIR" | awk 'NR==2 {print $4}')"
if [ "${AVAIL_KB:-0}" -lt 262144 ]; then
  echo "WARNING: Low disk space in $DIST_DIR (${AVAIL_KB} KB available)." >&2
  if [ -n "$BUILD_DIR" ] && [ -d "$BUILD_DIR" ]; then
    echo "INFO: Cleaning safe intermediate Mesa object files under $BUILD_DIR (keeping installed $MESA_OUT)."
    find "$BUILD_DIR" -type f -name '*.o' -delete
  fi
  AVAIL_KB="$(df -Pk "$DIST_DIR" | awk 'NR==2 {print $4}')"
  if [ "${AVAIL_KB:-0}" -lt 65536 ]; then
    echo "ERROR: Insufficient disk space to package Mesa/Turnip safely (${AVAIL_KB} KB free)." >&2
    exit 1
  fi
fi

# 1. Locate compiled libvulkan_freedreno.so (fail loudly if missing)
ICD_SO="$(find "$MESA_OUT" -type f -name "libvulkan_freedreno.so" -print -quit)"
if [ -z "$ICD_SO" ] || [ ! -s "$ICD_SO" ]; then
  echo "ERROR: Compiled libvulkan_freedreno.so not found or empty under $MESA_OUT" >&2
  exit 1
fi
echo "Found ICD shared library: $ICD_SO"

# 2. Strict ELF validation (architecture, type, SONAME, DT_NEEDED, Bionic check)
ELF_HDR="$WORK_TMP/elf-header.txt"
ELF_DYN="$WORK_TMP/elf-dynamic.txt"
"$READELF" -h "$ICD_SO" | tee "$ELF_HDR"
"$READELF" -d "$ICD_SO" | tee "$ELF_DYN"

if ! grep -qE "Type:[[:space:]]+DYN" "$ELF_HDR"; then
  echo "ERROR: libvulkan_freedreno.so is not a DYN shared object file." >&2
  exit 1
fi

if [ "$ABI" = "arm64-v8a" ]; then
  grep -q "ELF64" "$ELF_HDR"
  grep -qE "Machine:[[:space:]]+AArch64$" "$ELF_HDR"
  if grep -qE "libc\.so\.6|ld-linux" "$ELF_DYN"; then
    echo "ERROR: libvulkan_freedreno.so ARM64 is linked against Linux glibc instead of Android Bionic." >&2
    exit 1
  fi
  ARCHIVE_SUFFIX="android-arm64-bionic"
  META_ID="mesa-turnip-adreno"
  META_NAME="Mesa/Turnip Vulkan Driver"
  META_TARGET="android-bionic-api29-kgsl"
  META_FILE="mesa-turnip.meta.json"
  ICD_JSON_NAME="freedreno_icd.aarch64.json"
else
  grep -q "ELF32" "$ELF_HDR"
  grep -qE "Machine:[[:space:]]+ARM$" "$ELF_HDR"
  if grep -qE "ELF64|AArch64" "$ELF_HDR"; then
    echo "ERROR: Cross-ABI contamination: ELF64/AArch64 detected in ARMv7 Mesa/Turnip." >&2
    exit 1
  fi
  if grep -qE "libc\.so\.6|ld-linux|/system/lib64" "$ELF_DYN"; then
    echo "ERROR: libvulkan_freedreno.so ARMv7 is linked against Linux glibc or /system/lib64." >&2
    exit 1
  fi
  ARCHIVE_SUFFIX="android-armv7-bionic"
  META_ID="mesa-turnip-armv7"
  META_NAME="Mesa Turnip Adreno Vulkan (ARMv7)"
  META_TARGET="android-bionic-api29-kgsl-arm32"
  META_FILE="turnip32.meta.json"
  ICD_JSON_NAME="freedreno_icd.armv7l.json"
fi

SONAME="$(grep -E '\(SONAME\)' "$ELF_DYN" | sed -n 's/.*\[\(.*\)\].*/\1/p' | head -n1)"
if [ "$SONAME" != "libvulkan_freedreno.so" ]; then
  echo "ERROR: Unexpected SONAME '$SONAME' (expected 'libvulkan_freedreno.so')." >&2
  exit 1
fi
echo "Verified SONAME: $SONAME"

# 3. Prepare clean staging directory (preserve permissions & symlinks)
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR/lib" "$STAGE_DIR/share/vulkan/icd.d" "$STAGE_DIR/meta"
cp -a "$ICD_SO" "$STAGE_DIR/lib/libvulkan_freedreno.so"
chmod 0755 "$STAGE_DIR/lib/libvulkan_freedreno.so"

# Preserve any sibling symlinks or helper libraries next to libvulkan_freedreno.so
ICD_DIR="$(dirname "$ICD_SO")"
if [ -d "$ICD_DIR" ]; then
  find "$ICD_DIR" -maxdepth 1 -type l -name 'libvulkan_freedreno*.so*' -exec cp -a {} "$STAGE_DIR/lib/" \;
fi

# Include real Vulkan ICD metadata JSON from Mesa install, or emit matching ICD descriptor
MESA_ICD_JSON="$(find "$MESA_OUT" -type f -name 'freedreno_icd*.json' -print -quit)"
ICD_JSON_SOURCE="generated_standard"
if [ -n "$MESA_ICD_JSON" ] && [ -s "$MESA_ICD_JSON" ]; then
  cp -a "$MESA_ICD_JSON" "$STAGE_DIR/share/vulkan/icd.d/$(basename "$MESA_ICD_JSON")"
  ICD_JSON_NAME="$(basename "$MESA_ICD_JSON")"
  ICD_JSON_SOURCE="mesa_install"
else
  cat > "$STAGE_DIR/share/vulkan/icd.d/$ICD_JSON_NAME" <<EOF
{
    "file_format_version": "1.0.0",
    "ICD": {
        "library_path": "libvulkan_freedreno.so",
        "api_version": "1.3.0"
    }
}
EOF
fi

cp "$ELF_HDR" "$STAGE_DIR/meta/elf-header.txt"
cp "$ELF_DYN" "$STAGE_DIR/meta/elf-dynamic.txt"
cp "$DISK_REPORT" "$STAGE_DIR/meta/disk-usage.txt"

echo "=== Staging Directory Size (du -sh) ==="
du -sh "$STAGE_DIR"

# 4. Atomic direct TAR+XZ archive creation (no stdout pipeline, temp file in destination dir)
SAFE_VER="${MESA_VERSION//\//-}"
ARCHIVE_NAME="mesa-turnip-${SAFE_VER}-${ARCHIVE_SUFFIX}.tar.xz"
ARCHIVE_PATH="$DIST_DIR/$ARCHIVE_NAME"
TMP_ARCHIVE="$(mktemp "${DIST_DIR}/.tmp-${ARCHIVE_NAME}.XXXXXX")"

echo "Creating archive atomically: $ARCHIVE_PATH"
tar -cJf "$TMP_ARCHIVE" -C "$STAGE_DIR" .
chmod 0644 "$TMP_ARCHIVE"
mv -f "$TMP_ARCHIVE" "$ARCHIVE_PATH"
TMP_ARCHIVE=""

# 5. Full archive validation WITHOUT `tar | grep -q` (avoids SIGPIPE write error)
test -s "$ARCHIVE_PATH"
xz -t "$ARCHIVE_PATH"

LIST_FILE="$WORK_TMP/archive-listing.txt"
tar -tJf "$ARCHIVE_PATH" > "$LIST_FILE"
cat "$LIST_FILE"

grep -q "lib/libvulkan_freedreno.so" "$LIST_FILE"
grep -q "share/vulkan/icd.d/${ICD_JSON_NAME}" "$LIST_FILE"

SHA256_LINE="$(sha256sum "$ARCHIVE_PATH")"
echo "$SHA256_LINE" > "$DIST_DIR/${ARCHIVE_NAME}.sha256"
SHA256_HEX="$(echo "$SHA256_LINE" | awk '{print $1}')"
FILE_SIZE_BYTES="$(wc -c < "$ARCHIVE_PATH" | tr -d '[:space:]')"

# 6. Write build report & structured JSON manifest
{
  echo "NEXORA Mesa/Turnip Packaging Report"
  echo "==================================="
  echo "ABI: $ABI"
  echo "Version: $MESA_VERSION"
  echo "Archive: $ARCHIVE_NAME"
  echo "File Size (bytes): $FILE_SIZE_BYTES"
  echo "SHA-256: $SHA256_HEX"
  echo "SONAME: $SONAME"
  echo "Vulkan ICD JSON: share/vulkan/icd.d/$ICD_JSON_NAME ($ICD_JSON_SOURCE)"
  echo "XZ Integrity Test: PASS"
  echo "Archive Listing Check: PASS"
  echo ""
  echo "=== Archive Contents ==="
  cat "$LIST_FILE"
} | tee "$REPORT_PATH"

ARCHIVE_NAME="$ARCHIVE_NAME" \
MESA_VERSION="$MESA_VERSION" \
ABI="$ABI" \
META_ID="$META_ID" \
META_NAME="$META_NAME" \
META_TARGET="$META_TARGET" \
META_FILE="$META_FILE" \
SONAME="$SONAME" \
FILE_SIZE_BYTES="$FILE_SIZE_BYTES" \
SHA256_HEX="$SHA256_HEX" \
ELF_DYN="$ELF_DYN" \
ICD_JSON_NAME="$ICD_JSON_NAME" \
ICD_JSON_SOURCE="$ICD_JSON_SOURCE" \
DIST_DIR="$DIST_DIR" \
python3 - <<'PY'
import json, os, re

deps = []
with open(os.environ["ELF_DYN"], "r", encoding="utf-8") as f:
    for line in f:
        if "(NEEDED)" in line:
            m = re.search(r"\[([^\]]+)\]", line)
            if m and m.group(1) not in deps:
                deps.append(m.group(1))

meta = {
    "id": os.environ["META_ID"],
    "name": os.environ["META_NAME"],
    "version": os.environ["MESA_VERSION"],
    "architecture": os.environ["ABI"],
    "androidAbi": os.environ["ABI"],
    "target": os.environ["META_TARGET"],
    "license": "MIT",
    "soname": os.environ["SONAME"],
    "dependencies": deps,
    "icdJson": f"share/vulkan/icd.d/{os.environ['ICD_JSON_NAME']}",
    "icdJsonSource": os.environ["ICD_JSON_SOURCE"],
    "fileName": os.environ["ARCHIVE_NAME"],
    "fileSizeBytes": int(os.environ["FILE_SIZE_BYTES"]),
    "sha256": os.environ["SHA256_HEX"],
    "verificationStatus": "VERIFIED",
}
out_path = os.path.join(os.environ["DIST_DIR"], os.environ["META_FILE"])
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(meta, f, indent=2)
print(f"Wrote metadata manifest: {out_path}")
PY

echo "Mesa/Turnip packaging & validation PASSED for $ABI: $ARCHIVE_PATH ($FILE_SIZE_BYTES bytes, sha256=$SHA256_HEX)"
