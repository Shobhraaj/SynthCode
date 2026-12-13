"""Build dist/synthcode-extension-<version>.zip with manifest.json at the zip root."""

import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "extension"

version = json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8"))["version"]
target = ROOT / "dist" / f"synthcode-extension-{version}.zip"
target.parent.mkdir(exist_ok=True)

with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(SOURCE.rglob("*")):
        if path.is_file() and not path.name.startswith("."):
            archive.write(path, path.relative_to(SOURCE).as_posix())

print(target.relative_to(ROOT))
