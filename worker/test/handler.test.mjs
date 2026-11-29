import assert from "node:assert/strict";
import test from "node:test";
import jpeg from "jpeg-js";
import worker, { pickFood } from "../src/index.js";
import { paint } from "../src/score.js";

function jpegOf(kind) {
  const img = paint(kind);
  return jpeg.encode({ data: img.data, width: img.width, height: img.height }, 80).data;
}

function mockFetch(status) {
  const food = jpegOf("katsu");
  const noren = jpegOf("noren");
  return async (url) => {
    const u = String(url);
    if (status) return new Response("no", { status });
    if (u.includes("/media")) {
      const kind = u.includes("noren") ? "noren" : "katsu";
      return Response.json({ photoUri: `https://lh3.googleusercontent.com/${kind}` });
    }
    if (u.includes("lh3.googleusercontent.com/noren")) return new Response(noren, { status: 200 });
    if (u.includes("lh3.googleusercontent.com/katsu")) return new Response(food, { status: 200 });
    if (u.includes("/places/")) {
      return Response.json({
        photos: [
          { name: "places/x/photos/noren", authorAttributions: [{ displayName: "Noren", uri: "https://maps.google.com/a" }] },
          {
            name: "places/x/photos/katsu",
            authorAttributions: [
              { displayName: "A", uri: "https://maps.google.com/a", photoUri: "https://lh3.googleusercontent.com/ava" },
              { displayName: "B", uri: "https://maps.google.com/b", photoUri: "https://lh3.googleusercontent.com/avb" },
            ],
            googleMapsUri: "https://maps.google.com/photo",
          },
        ],
      });
    }
    return new Response("no", { status: 404 });
  };
}

test("403 is not a cached miss", async () => {
  await assert.rejects(() => pickFood("mockplace1", "k", mockFetch(403)), (err) => err.status === 403);
  const prev = globalThis.fetch;
  globalThis.fetch = mockFetch(403);
  try {
    const res = await worker.fetch(new Request("https://w.test/photo/mockplace1"), { GOOGLE_MAPS_API_KEY: "k" });
    assert.equal(res.status, 503);
    assert.match(res.headers.get("cache-control"), /no-store/);
  } finally {
    globalThis.fetch = prev;
  }
});

test("meta lists every author and omits the photo uri", async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = mockFetch(0);
  try {
    const res = await worker.fetch(new Request("https://w.test/photo/mockplace1?meta=1"), { GOOGLE_MAPS_API_KEY: "k" });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.photoUri, undefined);
    assert.equal(body.googleMapsUri, "https://maps.google.com/photo");
    assert.deepEqual(body.attributions.map((a) => a.name), ["A", "B"]);
    const redir = await worker.fetch(new Request("https://w.test/photo/mockplace1"), { GOOGLE_MAPS_API_KEY: "k" });
    assert.equal(redir.status, 302);
    assert.match(redir.headers.get("location"), /katsu/);
  } finally {
    globalThis.fetch = prev;
  }
});
