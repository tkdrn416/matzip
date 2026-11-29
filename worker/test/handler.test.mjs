import assert from "node:assert/strict";
import test from "node:test";
import jpeg from "jpeg-js";
import worker, { decodePng, handleRequest, pickFood } from "../src/index.js";
import { paint } from "../src/score.js";

const ORIGIN = { Origin: "https://tkdrn416.github.io" };
const ALLOW = new Set(["mockplace1"]);
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAIAAAADnC86AAAAMklEQVR4nO3NAQ0AMAgAoPs0JjaYiYzh5qAA0ZVvw19ZxWKxWCwWi8VisVgsFovFR+MBkRIB4I0GxLkAAAAASUVORK5CYII=",
  "base64",
);

function jpegOf(kind) {
  const img = paint(kind);
  return jpeg.encode({ data: img.data, width: img.width, height: img.height }, 80).data;
}

class MemCache {
  constructor() { this.map = new Map(); }
  async match(req) {
    const hit = this.map.get(req.url);
    return hit ? hit.clone() : undefined;
  }
  async put(req, res) { this.map.set(req.url, res.clone()); }
}

function placesBody() {
  return {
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
  };
}

function mockFetch(status, extra) {
  const food = jpegOf("katsu");
  const noren = jpegOf("noren");
  const calls = [];
  const fn = async (url) => {
    const u = String(url);
    calls.push(u);
    if (status) return new Response("key=SECRET", { status });
    if (extra && extra(u)) return extra(u);
    if (u.includes("/media")) {
      const kind = u.includes("noren") ? "noren" : "katsu";
      const uri = kind === "katsu" && u.includes("keyed")
        ? "https://lh3.googleusercontent.com/katsu?key=AIzaSECRET"
        : `https://lh3.googleusercontent.com/${kind}`;
      return Response.json({ photoUri: uri });
    }
    if (u.includes("lh3.googleusercontent.com/noren")) return new Response(noren, { status: 200 });
    if (u.includes("lh3.googleusercontent.com/katsu")) return new Response(food, { status: 200 });
    if (u.includes("/places/")) return Response.json(placesBody());
    return new Response("no", { status: 404 });
  };
  fn.calls = calls;
  return fn;
}

function call(path, fetchImpl, extra) {
  return handleRequest(
    new Request("https://w.test" + path, { headers: ORIGIN }),
    { GOOGLE_MAPS_API_KEY: "secret-key" },
    {},
    { allow: ALLOW, cache: new MemCache(), fetch: fetchImpl, ...extra },
  );
}

test("403 and 401 are not a cached miss and do not echo the key", async () => {
  await assert.rejects(() => pickFood("mockplace1", "k", mockFetch(403)), (err) => err.status === 403);
  for (const status of [401, 403]) {
    const fetchImpl = mockFetch(status);
    const res = await call("/photo/mockplace1", fetchImpl);
    assert.equal(res.status, 503);
    assert.match(res.headers.get("cache-control"), /no-store/);
    assert.equal(await res.text(), "upstream");
    assert.equal(fetchImpl.calls.length, 1);
  }
});

test("429 is a single upstream call", async () => {
  const fetchImpl = mockFetch(429);
  const res = await call("/photo/mockplace1", fetchImpl);
  assert.equal(res.status, 503);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.equal(fetchImpl.calls.length, 1);
});

test("meta lists every author, omits the photo uri, and the second view does not call Places", async () => {
  const fetchImpl = mockFetch(0);
  const cache = new MemCache();
  const deps = { allow: ALLOW, cache, fetch: fetchImpl };
  const env = { GOOGLE_MAPS_API_KEY: "secret-key" };
  const res = await handleRequest(new Request("https://w.test/photo/mockplace1?meta=1", { headers: ORIGIN }), env, {}, deps);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.photoUri, undefined);
  assert.equal(body.uri, undefined);
  assert.equal(body.googleMapsUri, "https://maps.google.com/photo");
  assert.deepEqual(body.attributions.map((a) => a.name), ["A", "B"]);
  const n = fetchImpl.calls.length;
  assert.ok(n >= 1);
  const redir = await handleRequest(new Request("https://w.test/photo/mockplace1", { headers: ORIGIN }), env, {}, deps);
  assert.equal(redir.status, 302);
  assert.match(redir.headers.get("location"), /katsu/);
  assert.doesNotMatch(redir.headers.get("location"), /key=/);
  assert.equal(fetchImpl.calls.length, n);
  assert.match(redir.headers.get("cache-control"), /max-age=0/);
});

test("an id outside the allowlist never calls Places", async () => {
  const fetchImpl = mockFetch(0);
  const res = await worker.fetch(
    new Request("https://w.test/photo/NotARealPlaceZZZ", { headers: ORIGIN }),
    { GOOGLE_MAPS_API_KEY: "secret-key" },
  );
  assert.equal(res.status, 404);
  assert.equal(fetchImpl.calls.length, 0);
  const res2 = await call("/photo/NotARealPlaceZZZ", fetchImpl);
  assert.equal(res2.status, 404);
  assert.equal(fetchImpl.calls.length, 0);
});

test("a key= photo uri is not the redirect", async () => {
  const fetchImpl = mockFetch(0, (u) => {
    if (u.includes("/places/")) {
      return Response.json({
        photos: [{
          name: "places/x/photos/keyed",
          authorAttributions: [{ displayName: "A", uri: "https://maps.google.com/a" }],
          googleMapsUri: "https://maps.google.com/photo",
        }],
      });
    }
    if (u.includes("/media")) {
      return Response.json({ photoUri: "https://lh3.googleusercontent.com/katsu?key=AIzaSECRET" });
    }
    return null;
  });
  const res = await call("/photo/mockplace1", fetchImpl);
  assert.notEqual(res.status, 302);
  assert.equal(res.headers.get("location"), null);
  const text = await res.text();
  assert.equal(text.includes("AIza"), false);
  assert.equal(text.includes("secret-key"), false);
});

test("a localhost referer is refused unless local dev is turned on", async () => {
  const fetchImpl = mockFetch(0);
  const denied = await handleRequest(
    new Request("https://w.test/photo/mockplace1", { headers: { Referer: "http://127.0.0.1/pwn" } }),
    { GOOGLE_MAPS_API_KEY: "secret-key" },
    {},
    { allow: ALLOW, cache: null, fetch: fetchImpl },
  );
  assert.equal(denied.status, 403);
  assert.equal(fetchImpl.calls.length, 0);
  const allowed = await handleRequest(
    new Request("https://w.test/photo/mockplace1", { headers: { Referer: "http://127.0.0.1/dev" } }),
    { GOOGLE_MAPS_API_KEY: "secret-key", ALLOW_LOCALHOST: "1" },
    {},
    { allow: ALLOW, cache: new MemCache(), fetch: fetchImpl },
  );
  assert.equal(allowed.status, 302);
});

test("the image and meta share one Place Details call", async () => {
  let details = 0;
  const fetchImpl = mockFetch(0);
  const slow = async (url) => {
    const u = String(url);
    if (u.includes("/places/") && !u.includes("/media")) {
      details += 1;
      await new Promise((r) => setTimeout(r, 30));
    }
    return fetchImpl(url);
  };
  const deps = { allow: ALLOW, cache: new MemCache(), fetch: slow };
  const env = { GOOGLE_MAPS_API_KEY: "secret-key" };
  const [img, meta] = await Promise.all([
    handleRequest(new Request("https://w.test/photo/mockplace1", { headers: ORIGIN }), env, {}, deps),
    handleRequest(new Request("https://w.test/photo/mockplace1?meta=1", { headers: ORIGIN }), env, {}, deps),
  ]);
  assert.equal(img.status, 302);
  assert.equal(meta.status, 200);
  assert.equal(details, 1);
});

test("a request with no origin is refused", async () => {
  const fetchImpl = mockFetch(0);
  const res = await handleRequest(
    new Request("https://w.test/photo/mockplace1"),
    { GOOGLE_MAPS_API_KEY: "secret-key" },
    {},
    { allow: ALLOW, cache: null, fetch: fetchImpl },
  );
  assert.equal(res.status, 403);
  assert.equal(fetchImpl.calls.length, 0);
});

test("png bytes decode and an undecodable body is not cached as no-food", async () => {
  const png = decodePng(PNG);
  assert.ok(png && png.width === 40 && png.data.length === 40 * 40 * 4);
  const fetchImpl = mockFetch(0, (u) => {
    if (u.includes("/places/")) {
      return Response.json({
        photos: [{
          name: "places/x/photos/weird",
          authorAttributions: [{ displayName: "A", uri: "https://maps.google.com/a" }],
          googleMapsUri: "https://maps.google.com/photo",
        }],
      });
    }
    if (u.includes("/media")) return Response.json({ photoUri: "https://lh3.googleusercontent.com/weird" });
    if (u.includes("lh3.googleusercontent.com/weird")) return new Response(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]), { status: 200 });
    return null;
  });
  const cache = new MemCache();
  const res = await handleRequest(
    new Request("https://w.test/photo/mockplace1", { headers: ORIGIN }),
    { GOOGLE_MAPS_API_KEY: "secret-key" },
    {},
    { allow: ALLOW, cache, fetch: fetchImpl },
  );
  assert.equal(res.status, 404);
  assert.match(res.headers.get("cache-control"), /no-store/);
  const again = await handleRequest(
    new Request("https://w.test/photo/mockplace1", { headers: ORIGIN }),
    { GOOGLE_MAPS_API_KEY: "secret-key" },
    {},
    { allow: ALLOW, cache, fetch: fetchImpl },
  );
  assert.equal(again.status, 404);
  assert.ok(fetchImpl.calls.length >= 4);
});
