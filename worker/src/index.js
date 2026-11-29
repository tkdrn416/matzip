import { inflateSync } from "node:zlib";
import jpeg from "jpeg-js";
import { ALLOW } from "./allowlist.js";
import { chooseScored, foodScoreFromRgba, MIN_SCORE } from "./score.js";

const FIELDS = [
  "photos.name",
  "photos.widthPx",
  "photos.heightPx",
  "photos.authorAttributions",
  "photos.googleMapsUri",
].join(",");

const DEFAULT_ORIGINS = ["https://tkdrn416.github.io"];
const UPSTREAM_PER_MIN = 24;
const CACHE_SECONDS = 600;
const MISS_SECONDS = 120;

function allowedOrigins(env) {
  const raw = (env && env.ALLOWED_ORIGINS) || DEFAULT_ORIGINS.join(",");
  return String(raw).split(",").map((s) => s.trim()).filter(Boolean);
}

function localDev(env) {
  const v = env && env.ALLOW_LOCALHOST;
  return v === "1" || v === "true";
}

function siteOk(value, origins, env) {
  if (!value) return false;
  let u;
  try { u = new URL(value); } catch { return false; }
  // 배포본은 localhost 를 받지 않는다. 로컬 워커만 ALLOW_LOCALHOST=1.
  if ((u.hostname === "127.0.0.1" || u.hostname === "localhost") && localDev(env)) return true;
  return origins.includes(u.origin);
}

function fromOurSite(request, origins, env) {
  return siteOk(request.headers.get("Origin"), origins, env) || siteOk(request.headers.get("Referer"), origins, env);
}

function cors(request, origins, env) {
  const origin = request.headers.get("Origin") || "";
  const headers = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
  if (siteOk(origin, origins, env)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function safeUri(uri) {
  if (typeof uri !== "string" || !uri.startsWith("https://")) return "";
  if (uri.includes("AIza") || uri.toLowerCase().includes("key=")) return "";
  return uri;
}

function cacheStore(deps) {
  if (deps && deps.cache !== undefined) return deps.cache;
  return (globalThis.caches && globalThis.caches.default) || null;
}

function recordKey(placeId) {
  return new Request(`https://matzip-photo-cache.internal/v1/${encodeURIComponent(placeId)}`);
}

function rateKey(ip) {
  const minute = Math.floor(Date.now() / 60000);
  return new Request(`https://matzip-photo-cache.internal/rl/${encodeURIComponent(ip)}/${minute}`);
}

async function readJson(cache, request) {
  if (!cache) return null;
  const hit = await cache.match(request);
  if (!hit) return null;
  return hit.json();
}

async function writeJson(cache, request, body, seconds) {
  if (!cache) return;
  await cache.put(request, new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${seconds}` },
  }));
}

/** 캐시 미스(Places 호출)만 센다. 콜로 캐시라 전역 한도는 아니고, 쿼터가 최종 한도다. */
async function underRate(cache, ip) {
  if (!cache) return true;
  const key = rateKey(ip);
  const hit = await cache.match(key);
  let n = 0;
  if (hit) n = Number(await hit.text()) || 0;
  n += 1;
  await cache.put(key, new Response(String(n), { headers: { "Cache-Control": "public, max-age=70" } }));
  return n <= UPSTREAM_PER_MIN;
}

async function placesJson(url, key, fetchImpl, fieldMask) {
  const headers = { "X-Goog-Api-Key": key };
  if (fieldMask) headers["X-Goog-FieldMask"] = fieldMask;
  const res = await fetchImpl(url, { headers });
  if (!res.ok) {
    const err = new Error("places " + res.status);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function authorsOf(ph) {
  return (ph.authorAttributions || [])
    .filter((a) => a && a.displayName)
    .map((a) => ({
      name: String(a.displayName).slice(0, 80),
      uri: a.uri || "",
      photoUri: safeUri(a.photoUri || ""),
    }));
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** 8비트 RGB/RGBA PNG. 그 밖은 null. */
export function decodePng(u8) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (u8.length < 29 || sig.some((b, i) => u8[i] !== b)) return null;
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let o = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (o + 8 <= u8.length) {
    const len = view.getUint32(o); o += 4;
    const type = String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]); o += 4;
    if (o + len + 4 > u8.length) return null;
    const data = u8.subarray(o, o + len); o += len + 4;
    if (type === "IHDR") {
      const ih = new DataView(data.buffer, data.byteOffset, data.byteLength);
      width = ih.getUint32(0);
      height = ih.getUint32(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  if (!width || !height || bitDepth !== 8 || interlace !== 0) return null;
  if (colorType !== 2 && colorType !== 6) return null;
  const bpp = colorType === 6 ? 4 : 3;
  let raw;
  try {
    raw = inflateSync(Buffer.concat(idat.map((c) => Buffer.from(c))));
  } catch {
    return null;
  }
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) return null;
  const out = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const row = new Uint8Array(stride);
  let i = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[i++];
    if (filter > 4) return null;
    for (let x = 0; x < stride; x++) row[x] = raw[i++];
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? row[x - bpp] : 0;
      const up = prev[x];
      const ul = x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v = (v + left) & 255;
      else if (filter === 2) v = (v + up) & 255;
      else if (filter === 3) v = (v + ((left + up) >> 1)) & 255;
      else if (filter === 4) v = (v + paeth(left, up, ul)) & 255;
      row[x] = v;
    }
    for (let x = 0; x < width; x++) {
      const s = x * bpp;
      const d = (y * width + x) * 4;
      out[d] = row[s];
      out[d + 1] = row[s + 1];
      out[d + 2] = row[s + 2];
      out[d + 3] = bpp === 4 ? row[s + 3] : 255;
    }
    prev.set(row);
  }
  return { data: out, width, height };
}

function decodeImage(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) {
    try {
      const decoded = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
      return { data: decoded.data, width: decoded.width, height: decoded.height };
    } catch {
      return null;
    }
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50) return decodePng(buf);
  return null;
}

async function scoreCandidate(ph, key, fetchImpl) {
  const path = String(ph.name).split("/").map(encodeURIComponent).join("/");
  const meta = await placesJson(
    `https://places.googleapis.com/v1/${path}/media?maxHeightPx=120&maxWidthPx=120&skipHttpRedirect=true`,
    key,
    fetchImpl,
    "",
  );
  const uri = safeUri(meta.photoUri || "");
  if (!uri) return { skip: true };
  const img = await fetchImpl(uri);
  if (!img.ok) return { skip: true };
  const buf = new Uint8Array(await img.arrayBuffer());
  const decoded = decodeImage(buf);
  if (!decoded) return { undecodable: true };
  return {
    uri,
    score: foodScoreFromRgba(decoded.data, decoded.width, decoded.height),
    googleMapsUri: safeUri(ph.googleMapsUri || ""),
    attributions: authorsOf(ph),
  };
}

/**
 * cache: "long" 채점 결과, "short" 음식 없음, "none" 포맷을 못 읽어 캐시하지 않음.
 * 401/403/429 는 그대로 올린다. 429 는 다시 치지 않는다.
 */
export async function pickReport(placeId, key, fetchImpl = fetch) {
  const detail = await placesJson(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=ja&regionCode=JP`,
    key,
    fetchImpl,
    FIELDS,
  );
  const photos = (detail.photos || []).filter((ph) => ph && ph.name).slice(0, 4);
  if (!photos.length) return { best: null, cache: "short" };
  const rows = [];
  let decoded = 0;
  let undecodable = 0;
  for (const ph of photos) {
    const row = await scoreCandidate(ph, key, fetchImpl);
    if (row && row.undecodable) undecodable++;
    else if (row && row.uri) {
      decoded++;
      rows.push(row);
    }
  }
  const best = chooseScored(rows, MIN_SCORE);
  if (best) return { best, cache: "long" };
  if (decoded > 0) return { best: null, cache: "short" };
  if (undecodable > 0) return { best: null, cache: "none" };
  return { best: null, cache: "none" };
}

export async function pickFood(placeId, key, fetchImpl = fetch) {
  const report = await pickReport(placeId, key, fetchImpl);
  return report.best;
}

function clientHeaders(request, origins, env) {
  return { ...cors(request, origins, env), "Cache-Control": "private, max-age=0, must-revalidate" };
}

function fromRecord(request, origins, env, record, wantMeta) {
  if (!record || record.none) {
    return new Response("no food photo", {
      status: 404,
      headers: { ...cors(request, origins, env), "Cache-Control": "public, max-age=120" },
    });
  }
  if (wantMeta) {
    return Response.json(
      { attributions: record.attributions || [], googleMapsUri: record.googleMapsUri || "" },
      { headers: clientHeaders(request, origins, env) },
    );
  }
  if (!record.uri) {
    return new Response("no food photo", { status: 404, headers: { ...cors(request, origins, env), "Cache-Control": "no-store" } });
  }
  return new Response(null, {
    status: 302,
    headers: { ...clientHeaders(request, origins, env), Location: record.uri },
  });
}

// 같은 장소의 사진과 ?meta=1 이 동시에 오면 Place Details 는 한 번만. 끝난 약속은 바로 지운다.
const inflight = new Map();
function singleFlight(placeId, work) {
  const cur = inflight.get(placeId);
  if (cur) return cur;
  const p = Promise.resolve().then(work).finally(() => {
    if (inflight.get(placeId) === p) inflight.delete(placeId);
  });
  inflight.set(placeId, p);
  return p;
}

export async function handleRequest(request, env, ctx, deps = {}) {
  const origins = allowedOrigins(env);
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    if (!fromOurSite(request, origins, env)) {
      return new Response("forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    return new Response(null, { headers: cors(request, origins, env) });
  }
  const m = url.pathname.match(/^\/photo\/([^/]+)$/);
  if (!m || request.method !== "GET") {
    return new Response("not found", { status: 404, headers: cors(request, origins, env) });
  }
  if (!fromOurSite(request, origins, env)) {
    return new Response("forbidden", { status: 403, headers: { ...cors(request, origins, env), "Cache-Control": "no-store" } });
  }
  const placeId = decodeURIComponent(m[1]);
  if (!/^[A-Za-z0-9_-]{8,}$/.test(placeId)) {
    return new Response("bad id", { status: 400, headers: { ...cors(request, origins, env), "Cache-Control": "no-store" } });
    }
    const allow = deps.allow || ALLOW;
    if (!allow.has(placeId)) {
      return new Response("unknown", { status: 404, headers: { ...cors(request, origins, env), "Cache-Control": "no-store" } });
    }
    if (!env.GOOGLE_MAPS_API_KEY) {
      return new Response("unconfigured", { status: 503, headers: { ...cors(request, origins, env), "Cache-Control": "no-store" } });
    }
    const wantMeta = url.searchParams.get("meta") === "1";
    const cache = cacheStore(deps);
    const fetchImpl = deps.fetch || fetch;
    try {
      const cached = await readJson(cache, recordKey(placeId));
      if (cached) return fromRecord(request, origins, env, cached, wantMeta);
    } catch { /* 캐시가 없으면 Places 로 */ }
    const ip = request.headers.get("CF-Connecting-IP") || "0";
    try {
      const outcome = await singleFlight(placeId, async () => {
        try {
          const again = await readJson(cache, recordKey(placeId));
          if (again) return { record: again };
        } catch { /* 아래서 새로 고른다 */ }
        try {
          if (!(await underRate(cache, ip))) return { limited: true };
        } catch { /* 한도 저장이 실패해도 허용 목록 안의 요청은 진행 */ }
        const report = await pickReport(placeId, env.GOOGLE_MAPS_API_KEY, fetchImpl);
        if (report.cache === "none") return { uncached: true };
        const record = report.best
          ? {
            uri: report.best.uri,
            attributions: report.best.attributions || [],
            googleMapsUri: report.best.googleMapsUri || "",
          }
          : { none: true };
        try {
          await writeJson(cache, recordKey(placeId), record, report.cache === "long" ? CACHE_SECONDS : MISS_SECONDS);
        } catch { /* 응답은 그대로 */ }
        return { record };
      });
      if (outcome.limited) {
        return new Response("slow down", {
          status: 429,
          headers: { ...cors(request, origins, env), "Cache-Control": "no-store", "Retry-After": "60" },
        });
      }
      if (outcome.uncached) {
        return new Response("no food photo", {
          status: 404,
          headers: { ...cors(request, origins, env), "Cache-Control": "no-store" },
        });
      }
      return fromRecord(request, origins, env, outcome.record, wantMeta);
    } catch (err) {
      const status = err && err.status;
      console.log(JSON.stringify({ level: "error", placeId, status: status || 0 }));
      if (status === 401 || status === 403 || status === 429) {
        return new Response("upstream", { status: 503, headers: { ...cors(request, origins, env), "Cache-Control": "no-store" } });
      }
      return new Response("error", { status: 502, headers: { ...cors(request, origins, env), "Cache-Control": "no-store" } });
    }
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};
