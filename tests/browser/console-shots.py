"""The product pictures as WebP: PNG folder -> WebP folder, each checked against fixtures/shots.json.

python console-shots.py <png folder> <webp folder>
"""
import json
import sys
from pathlib import Path

from PIL import Image

source, target = Path(sys.argv[1]), Path(sys.argv[2])
shots = json.loads((Path(__file__).parent / "fixtures/shots.json").read_text("utf-8"))
target.mkdir(parents=True, exist_ok=True)
missing, total = [], 0
for shot in shots:
    for lang in ("en", "fa"):
        for theme in ("light", "dark"):
            name = f"{shot['name']}-{lang}-{theme}"
            png = source / f"{name}.png"
            if not png.exists():
                missing.append(name)
                continue
            with Image.open(png) as image:
                if image.size != (shot["width"], shot["height"]):
                    sys.exit(f"{name}: {image.size} is not {shot['width']}x{shot['height']}")
                file = target / f"{name}.webp"
                image.convert("RGB").save(file, "WEBP", quality=78, method=6)
            total += file.stat().st_size
            print(f"{file.stat().st_size / 1024:7.1f} KB  {name}")
print(f"{total / 1024 / 1024:.2f} MB in all")
if missing:
    sys.exit("Missing: " + ", ".join(missing))
