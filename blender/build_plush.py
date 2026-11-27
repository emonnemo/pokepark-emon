#!/usr/bin/env python3
"""Build one or all Blender plushie scripts into web/public/models/*.glb + previews."""

from __future__ import annotations

import argparse
import os
import subprocess
import sys

BLENDER_BIN = "/Applications/Blender.app/Contents/MacOS/Blender"
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLUSH_SCRIPTS_DIR = os.path.join(REPO_ROOT, "blender", "plushies")
MODELS_OUT_DIR = os.path.join(REPO_ROOT, "web", "public", "models")
PREVIEWS_OUT_DIR = os.path.join(REPO_ROOT, "blender", "previews")


def build_one(name: str, skip_preview: bool = False) -> int:
    script_path = os.path.join(PLUSH_SCRIPTS_DIR, f"{name}.py")
    if not os.path.isfile(script_path):
        print(f"Error: plush script not found: {script_path}", file=sys.stderr)
        return 1

    os.makedirs(MODELS_OUT_DIR, exist_ok=True)
    os.makedirs(PREVIEWS_OUT_DIR, exist_ok=True)

    glb_path = os.path.join(MODELS_OUT_DIR, f"{name}.glb")
    cmd = [
        BLENDER_BIN,
        "--background",
        "--factory-startup",
        "--python",
        script_path,
        "--",
        "--output",
        glb_path,
        "--preview-dir",
        "" if skip_preview else PREVIEWS_OUT_DIR,
    ]

    print(f"Building plush '{name}' -> {glb_path}")
    result = subprocess.run(cmd)
    if result.returncode != 0:
        print(f"Blender failed for '{name}' with exit code {result.returncode}", file=sys.stderr)
        return result.returncode

    print(f"Done: {glb_path}")
    if not skip_preview:
        print(f"Previews saved in: {PREVIEWS_OUT_DIR}/{name}_*.png")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Compile Blender plush scripts to GLB.")
    parser.add_argument(
        "names",
        nargs="+",
        help="Plush script name(s) under blender/plushies/ (without .py), or 'all'.",
    )
    parser.add_argument(
        "--no-preview",
        action="store_true",
        help="Skip rendering preview PNGs (faster export).",
    )
    args = parser.parse_args()

    if not os.path.isfile(BLENDER_BIN):
        print(f"Error: Blender binary not found at {BLENDER_BIN}", file=sys.stderr)
        return 1

    targets = args.names
    if targets == ["all"]:
        targets = sorted(
            os.path.splitext(f)[0]
            for f in os.listdir(PLUSH_SCRIPTS_DIR)
            if f.endswith(".py") and not f.startswith("_")
        )

    for name in targets:
        rc = build_one(name, skip_preview=args.no_preview)
        if rc != 0:
            return rc
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
