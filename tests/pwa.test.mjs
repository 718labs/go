import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

test("manifest installable", () => {
  const m = JSON.parse(read("manifest.webmanifest"));
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, ".");
  assert.equal(m.scope, ".");
  const sizes = m.icons.map((i) => i.sizes + i.purpose);
  assert.ok(sizes.includes("192x192any"));
  assert.ok(sizes.includes("512x512any"));
  assert.ok(sizes.includes("512x512maskable"));
});

test("versioned assets consistent across index, app, sw", () => {
  const v = "20261223-go00001";
  assert.ok(read("index.html").includes("?v=" + v));
  assert.ok(read("src/app.js").includes("pwa.js?v=" + v));
  assert.ok(read("sw.js").includes("go-" + v));
  assert.ok(read("SPEC.md").includes(v));
});

test("install instructions and pointer input present", () => {
  const html = read("index.html");
  assert.ok(html.includes("Install on your phone"));
  assert.ok(html.includes("Add to Home Screen"));
  const app = read("src/app.js");
  assert.ok(app.includes("pointerdown"));
  assert.ok(read("src/styles/app.css").includes("@media (hover: hover) and (pointer: fine)"));
});

test("icons and shell files exist", () => {
  for (const f of ["favicon.ico", "favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "maskable-512.png", ".nojekyll", "SPEC.md", "README.md"]) {
    assert.ok(existsSync(new URL(f, root)), f);
  }
});
