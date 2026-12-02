"""Count distinct authored blue RGB values in interface source at a Git revision."""
import argparse
import colorsys
import re
import subprocess
from pathlib import PurePosixPath

INTERFACES = ("apps", "packages", "deploy/synthetic/oidc-issuer/Issuer.java")
EXTENSIONS = {".css", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".html", ".svg", ".java"}
EXCLUDE = re.compile(r"(^|/)(tests?|__tests__|fixtures?|evidence|dist)/|\.(test|spec)\.")
COLOR = re.compile(r"#([0-9a-f]{3,8})\b|\brgba?\(([\d.,%\s/]+)\)", re.I)


def authored_colors(source):
    for match in COLOR.finditer(source):
        value, components = match.groups()
        if value:
            if len(value) in (3, 4):
                value = "".join(channel * 2 for channel in value[:3])
            elif len(value) in (6, 8):
                value = value[:6]
            else:
                continue
            yield value.upper()
        else:
            channels = re.findall(r"\d+(?:\.\d+)?%?", components)[:3]
            if len(channels) == 3:
                rgb = [round(255 * float(x[:-1]) / 100 if x.endswith("%") else float(x)) for x in channels]
                if all(0 <= x <= 255 for x in rgb):
                    yield "".join(f"{x:02X}" for x in rgb)


def count_blues(ref):
    revision = subprocess.check_output(["git", "rev-parse", "--verify", "--end-of-options", ref + "^{commit}"], text=True).strip()
    files = subprocess.check_output(["git", "ls-tree", "-r", "-z", revision, "--", *INTERFACES])
    blobs = set()
    for entry in files.split(b"\0"):
        if not entry:
            continue
        metadata, path = entry.decode().split("\t", 1)
        if PurePosixPath(path).suffix in EXTENSIONS and not EXCLUDE.search(path):
            blobs.add(metadata.split()[2])
    colors = set()
    # One Git process for the entire tree, including historical counts.
    with subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as git:
        for blob in sorted(blobs):
            git.stdin.write((blob + "\n").encode())
            git.stdin.flush()
            size = int(git.stdout.readline().split()[2])
            colors.update(authored_colors(git.stdout.read(size).decode("utf-8-sig")))
            git.stdout.read(1)
        git.stdin.close()
    blues = set()
    for color in colors:
        rgb = [int(color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        hue, _, saturation = colorsys.rgb_to_hls(*rgb)
        if 195 <= round(hue * 360, 8) <= 250 and round(saturation, 8) >= 0.15:
            blues.add(color)
    return blues


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ref", nargs="?", default="HEAD")
    args = parser.parse_args()
    blues = count_blues(args.ref)
    print(f"{args.ref}: {len(blues)} distinct blues, {len(blues - {'073656'})} apart from Sign in (#073656).")
