"""Report pixel changes in matching Playwright captures."""
from html import escape
import json
from pathlib import Path
import sys

from PIL import Image, ImageChops


def compare(before_path, after_path, diff_path):
    with Image.open(before_path) as first, Image.open(after_path) as second:
        before, after = first.convert("RGB"), second.convert("RGB")
    if before.size != after.size:
        return f"Size changed from {before.width}×{before.height} to {after.width}×{after.height}"
    channels = ImageChops.difference(before, after).split()
    mask = ImageChops.lighter(ImageChops.lighter(channels[0], channels[1]), channels[2])
    changed = before.width * before.height - mask.histogram()[0]
    if changed == 0:
        return "Identical"
    diff_path.parent.mkdir(parents=True, exist_ok=True)
    mask = mask.point([0] + [255] * 255)
    preview = Image.blend(after, Image.new("RGB", after.size, "white"), 0.7)
    preview.paste("#ce3266", mask=mask)
    preview.save(diff_path, optimize=True)
    return f"{changed:,} pixels changed ({changed / (before.width * before.height):.2%})"


def main(root):
    before, after = root / "before", root / "after"
    paths = sorted({image.relative_to(before) for image in before.glob("*/*.png")}
                   | {image.relative_to(after) for image in after.glob("*/*.png")})
    if not paths:
        raise SystemExit("No browser captures to compare.")
    rows = []
    missing = []
    for path in paths:
        previous, current, diff = before / path, after / path, root / "diff" / path
        if previous.exists() and current.exists():
            status = compare(previous, current, diff)
        elif current.exists():
            status = "New screen"
        else:
            status = "Missing capture"
            missing.append(path.as_posix())
        layout = json.loads(current.with_suffix(".json").read_text()) if current.exists() else {}
        rows.append({"capture": path.as_posix(), "change": status,
                     "overflow": layout.get("scrollWidth", 0) - layout.get("width", 0)})
    (root / "comparison.json").write_text(json.dumps(rows, indent=2) + "\n")

    def link(folder, path):
        target = root / folder / path
        if not target.is_file():
            return ""
        href = escape(target.relative_to(root).as_posix(), quote=True)
        return f'<a href="{href}">{folder.title()}</a>'

    with (root / "index.html").open("w") as report:
        report.write("""<!doctype html><meta charset="utf-8"><title>Console before and after</title>
<style>body{font:16px system-ui;margin:2rem;color:#182322}table{border-collapse:collapse}
th,td{text-align:start;padding:.55rem;border-bottom:1px solid #ccd5d2}</style>
<h1>Console before and after</h1>
<p>Images use synthetic data. Pixel changes are highlighted in pink. Overflow is the document width beyond the viewport in CSS pixels.</p>
<table><thead><tr><th>Capture<th>Result<th>Overflow<th>Before<th>After<th>Diff</tr></thead><tbody>
""")
        for row in rows:
            path = row["capture"]
            links = "".join(f"<td>{link(folder, path)}</td>" for folder in ("before", "after", "diff"))
            report.write(f"<tr><td>{escape(path)}<td>{escape(row['change'])}<td>{row['overflow']}{links}</tr>\n")
        report.write("</tbody></table>\n")
    print(f"{len(rows)} captures indexed; {sum(row['change'] == 'Identical' for row in rows)} identical; {len(missing)} missing.")
    if missing:
        raise SystemExit("Missing captures: " + ", ".join(missing))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
