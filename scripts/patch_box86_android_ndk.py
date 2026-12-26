#!/usr/bin/env python3
"""Minimal, idempotent Android NDK Clang C99 patcher for upstream ptitSeb/box86 (v0.3.8).

Fixes verified compile errors & UB diagnostics on Android NDK r27c (Clang, target
armv7a-none-linux-androideabi29) without suppressing compiler warnings or altering
x86 emulation semantics:

1. C99 float classification macros in src/emu/{x86run0f.c,x86run660f.c,x86runf30f.c}:
   - Upstream v0.3.8 uses non-standard `isnanf()` / `isinff()` and only declares
     them under `#ifdef TERMUX`, not `#ifdef ANDROID`.
   - Replaces call sites with standard C99 `<math.h>` type-generic macros
     `isnan()` / `isinf()` (preserving exact IEEE-754 behavior for float operands,
     matching existing calls in the same files).

2. Out-of-bounds `ED->word[2]` (-Warray-bounds) in src/emu/x86run0f.c (SGDT / SIDT):
   - `reg32_t` defines `uint16_t word[2]` (4 bytes), while x86 SGDT/SIDT write a
     6-byte GDTR/IDTR pseudo-descriptor (2-byte limit + 4-byte base) to memory.
   - Replaces `ED->word[0..2]` writes with a strict-aliasing-compliant, unaligned-safe
     6-byte `memcpy((void*)(uintptr_t)ED, ...)` (test->mem is 16 bytes under
     TEST_INTERPRETER), leaving `reg32_t` size and modrm.h untouched.

3. Verifies `<math.h>` / `<string.h>` includes and `libm` (`m`) linkage in CMakeLists.txt.
"""

from __future__ import annotations

import pathlib
import re
import sys

EMU_FILES = (
    "src/emu/x86run0f.c",
    "src/emu/x86run660f.c",
    "src/emu/x86runf30f.c",
)

SGDT_OLD = (
    "                    case 0:                 /* SGDT Ed */\n"
    "                        ED->word[0] = 0x7f;    // dummy return...\n"
    "                        ED->word[1] = 0x000c;\n"
    "                        ED->word[2] = 0xd000;\n"
    "                        break;"
)
SGDT_NEW = (
    "                    case 0:                 /* SGDT Ed */\n"
    "                        {\n"
    "                            static const uint16_t gdtr[3] = { 0x7f, 0x000c, 0xd000 }; // dummy return...\n"
    "                            memcpy((void*)(uintptr_t)ED, gdtr, sizeof(gdtr));\n"
    "                        }\n"
    "                        break;"
)

SIDT_OLD = (
    "                    case 1:                 /* SIDT Ed */\n"
    "                        ED->word[0] = 0xfff;    // dummy return, like \"disabled\"\n"
    "                        ED->word[1] = 0;\n"
    "                        ED->word[2] = 0;\n"
    "                        break;"
)
SIDT_NEW = (
    "                    case 1:                 /* SIDT Ed */\n"
    "                        {\n"
    "                            static const uint16_t idtr[3] = { 0xfff, 0, 0 }; // dummy return, like \"disabled\"\n"
    "                            memcpy((void*)(uintptr_t)ED, idtr, sizeof(idtr));\n"
    "                        }\n"
    "                        break;"
)


def patch_emu_file(root: pathlib.Path, rel_path: str) -> dict[str, int]:
    path = root / rel_path
    if not path.is_file():
        raise FileNotFoundError(f"Missing expected Box86 file: {path}")

    text = path.read_text(encoding="utf-8")
    if "#include <math.h>" not in text:
        raise RuntimeError(f"{rel_path} does not include <math.h>")
    if "#include <string.h>" not in text:
        raise RuntimeError(f"{rel_path} does not include <string.h>")

    # Replace call sites only (do not touch `extern int isinff(float);` prototypes inside #ifdef TERMUX)
    new_text, isinf_count = re.subn(r"(?<!\bint\s)\bisinff\s*\(", "isinf(", text)
    new_text, isnan_count = re.subn(r"(?<!\bint\s)\bisnanf\s*\(", "isnan(", new_text)

    sgdt_fixed = 0
    sidt_fixed = 0
    if rel_path == "src/emu/x86run0f.c":
        if SGDT_OLD in new_text:
            new_text = new_text.replace(SGDT_OLD, SGDT_NEW, 1)
            sgdt_fixed = 1
        elif "gdtr[3]" not in new_text:
            raise RuntimeError("Could not match SGDT Ed block in src/emu/x86run0f.c")

        if SIDT_OLD in new_text:
            new_text = new_text.replace(SIDT_OLD, SIDT_NEW, 1)
            sidt_fixed = 1
        elif "idtr[3]" not in new_text:
            raise RuntimeError("Could not match SIDT Ed block in src/emu/x86run0f.c")

        if "ED->word[2]" in new_text:
            raise RuntimeError("Remaining out-of-bounds ED->word[2] access in src/emu/x86run0f.c")

    if new_text != text:
        path.write_text(new_text, encoding="utf-8")

    return {
        "isinff_calls_fixed": isinf_count,
        "isnanf_calls_fixed": isnan_count,
        "sgdt_fixed": sgdt_fixed,
        "sidt_fixed": sidt_fixed,
    }


def verify_libm_linkage(root: pathlib.Path) -> None:
    cmake_path = root / "CMakeLists.txt"
    if not cmake_path.is_file():
        raise FileNotFoundError(f"Missing CMakeLists.txt at {cmake_path}")
    cmake = cmake_path.read_text(encoding="utf-8")
    if "target_link_libraries(${BOX86} dynarec interpreter m dl)" not in cmake:
        raise RuntimeError(
            "Expected Android libm linkage `target_link_libraries(${BOX86} dynarec interpreter m dl)` not found in CMakeLists.txt"
        )


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("Usage: python3 scripts/patch_box86_android_ndk.py <box86-src-dir>", file=sys.stderr)
        return 2

    root = pathlib.Path(argv[1]).resolve()
    if not root.is_dir():
        print(f"ERROR: Box86 source directory not found: {root}", file=sys.stderr)
        return 1

    print(f"Patching Box86 Android NDK C99 compatibility in: {root}")
    for rel in EMU_FILES:
        stats = patch_emu_file(root, rel)
        print(
            f"  {rel}: isinff->{stats['isinff_calls_fixed']}, "
            f"isnanf->{stats['isnanf_calls_fixed']}, "
            f"sgdt={stats['sgdt_fixed']}, sidt={stats['sidt_fixed']}"
        )

    verify_libm_linkage(root)
    print("  CMakeLists.txt: verified Android libm (m) linkage")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
