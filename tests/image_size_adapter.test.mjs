// Metro must resolve the patched image-size through the adapter, for bytes and for paths.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const metro = createRequire(createRequire(import.meta.url).resolve("metro/package.json"));
const size = metro("image-size");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"/>');

test("metro resolves image-size 2.0.3 or newer", () => {
  const adapter = createRequire(metro.resolve("image-size"));
  const entry = adapter.resolve("image-size-2").replaceAll("\\", "/");
  const { name, version } = adapter(entry.slice(0, entry.lastIndexOf("/dist/")) + "/package.json");
  assert.equal(name, "image-size");
  const [major, minor, patch] = version.split(".").map(Number);
  assert.ok(major > 2 || (major === 2 && (minor > 0 || patch >= 3)), version);
});

test("bytes and paths both give dimensions", () => {
  assert.deepEqual([size(png).width, size(png).height], [1, 1]);
  assert.deepEqual([size(svg).width, size(svg).height], [24, 12]);
  const dir = mkdtempSync(join(tmpdir(), "image-size-"));
  try {
    const file = join(dir, "a.png");
    writeFileSync(file, png);
    assert.equal(size(file).width, 1);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("unrecognised bytes are refused", () => {
  assert.throws(() => size(Buffer.from("not an image")));
});
