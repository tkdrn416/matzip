import jpeg from "jpeg-js";
import { chooseScored, foodScoreFromRgba, MIN_SCORE } from "./score.js";

const FIELDS = [
  "photos.name",
  "photos.widthPx",
  "photos.heightPx",
  "photos.authorAttributions",
  "photos.googleMapsUri",
].join(",");

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function safeUri(uri) {
  if (typeof uri !== "string" || !uri.startsWith("https://")) return "";
  if (uri.includes("AIza") || uri.toLowerCase().includes("key=")) return "";
  return uri;
}

async function placesJson(url, key, fetchImpl, fieldMask, attempt = 0) {
  const headers = { "X-Goog-Api-Key": key };
  if (fieldMask) headers["X-Goog-FieldMask"] = fieldMask;
  const res = await fetchImpl(url, { headers });
  if ((res.status === 429 || res.status === 500 || res.status === 503) && attempt < 3) {
    await new Promise((r) => setTimeout(r, 200 * 2 ** attempt));
    return placesJson(url, key, fetchImpl, fieldMask, attempt + 1);
  }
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

async function scoreCandidate(ph, key, fetchImpl) {
  const path = String(ph.name).split("/").map(encodeURIComponent).join("/");
  const meta = await placesJson(
    `https://places.googleapis.com/v1/${path}/media?maxHeightPx=120&maxWidthPx=120&skipHttpRedirect=true`,
    key,
    fetchImpl,
    "",
  );
  const uri = safeUri(meta.photoUri || "");
  if (!uri) return null;
  const img = await fetchImpl(uri);
  if (!img.ok) return null;
  const buf = new Uint8Array(await img.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let decoded;
  try {
    decoded = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
  } catch {
    return null;
  }
  return {
    uri,
    score: foodScoreFromRgba(decoded.data, decoded.width, decoded.height),
    googleMapsUri: safeUri(ph.googleMapsUri || ""),
    attributions: authorsOf(ph),
  };
}

/** 후보를 전부 채점한 뒤 음식 사진을 고른다. 401/403/429 는 그대로 올린다. */
export async function pickFood(placeId, key, fetchImpl = fetch) {
  const detail = await placesJson(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=ja&regionCode=JP`,
    key,
    fetchImpl,
    FIELDS,
  );
  const photos = (detail.photos || []).filter((ph) => ph && ph.name).slice(0, 4);
  const rows = [];
  for (const ph of photos) {
    const row = await scoreCandidate(ph, key, fetchImpl);
    if (row) rows.push(row);
  }
  const best = chooseScored(rows, MIN_SCORE);
  return best;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: cors() });
    const m = url.pathname.match(/^\/photo\/([^/]+)$/);
    if (!m || request.method !== "GET") {
      return new Response("not found", { status: 404, headers: cors() });
    }
    const placeId = decodeURIComponent(m[1]);
    if (!/^[A-Za-z0-9_-]{8,}$/.test(placeId)) {
      return new Response("bad id", { status: 400, headers: { ...cors(), "Cache-Control": "no-store" } });
    }
    if (!env.GOOGLE_MAPS_API_KEY) {
      return new Response("unconfigured", { status: 503, headers: { ...cors(), "Cache-Control": "no-store" } });
    }
    try {
      const picked = await pickFood(placeId, env.GOOGLE_MAPS_API_KEY);
      if (!picked) {
        return new Response("no food photo", {
          status: 404,
          headers: { ...cors(), "Cache-Control": "public, max-age=120" },
        });
      }
      if (url.searchParams.get("meta") === "1") {
        return Response.json(
          { attributions: picked.attributions, googleMapsUri: picked.googleMapsUri },
          { headers: { ...cors(), "Cache-Control": "public, max-age=600" } },
        );
      }
      return new Response(null, {
        status: 302,
        headers: {
          ...cors(),
          Location: picked.uri,
          "Cache-Control": "public, max-age=600",
        },
      });
    } catch (err) {
      const status = err && err.status;
      // 권한·쿼터를 '음식 없음'으로 캐시하지 않는다.
      if (status === 401 || status === 403 || status === 429) {
        return new Response("upstream", { status: 503, headers: { ...cors(), "Cache-Control": "no-store" } });
      }
      return new Response("error", { status: 502, headers: { ...cors(), "Cache-Control": "no-store" } });
    }
  },
};
