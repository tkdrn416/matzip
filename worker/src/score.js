/** Python scripts/google_photos.py food_score 와 같은 거름망. 40×40 RGB. */
export const MIN_SCORE = 0.3;

export function foodScoreFromRgba(data, width, height) {
  if (width < 24 || height < 24) return -1;
  const aspect = width / height;
  if (aspect > 2.05 || aspect < 0.45) return -1;
  const pix = downsample(data, width, height, 40);
  const n = 40 * 40;
  let warm = 0, sky = 0, green = 0, gray = 0, satSum = 0, topSky = 0;
  let redFlat = 0, wood = 0, pale = 0, chroma = 0, tex = 0, texN = 0;
  const topN = 40 * 12;
  for (let i = 0; i < n; i++) {
    const r = pix[i * 3], g = pix[i * 3 + 1], b = pix[i * 3 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    satSum += sat;
    if (r > b + 18 && r > 70 && r >= g - 15) warm++;
    if (b > r + 22 && b > 105 && g > r) {
      sky++;
      if (i < topN) topSky++;
    }
    if (g > r + 16 && g > b + 4 && g > 55) green++;
    if (sat < 0.12 && mx > 60 && mx < 220) gray++;
    if (r > 150 && g < 90 && b < 90 && r > g + 50) redFlat++;
    if (r > b + 25 && g > b + 8 && sat < 0.48 && r > 70 && r < 190) wood++;
    if (mx > 200) pale++;
    if (sat > 0.16 && mx > 40 && mx < 245) chroma++;
    if (i % 40 !== 39) {
      const nr = pix[(i + 1) * 3], ng = pix[(i + 1) * 3 + 1], nb = pix[(i + 1) * 3 + 2];
      tex += Math.abs(r - nr) + Math.abs(g - ng) + Math.abs(b - nb);
      texN++;
    }
  }
  const warmR = warm / n, skyR = sky / n, topR = topSky / topN;
  const greenR = green / n, grayR = gray / n, satM = satSum / n;
  const redR = redFlat / n, woodR = wood / n, paleR = pale / n, chromaR = chroma / n;
  const texture = texN ? tex / texN / (255 * 3) : 0;
  let score = 0.55 * warmR + 0.35 * satM + 0.08 * Math.min(greenR, 0.22) - 0.85 * topR - 0.45 * skyR - 0.30 * Math.max(0, grayR - 0.55);
  if (topR > 0.25 && warmR < 0.30) score -= 0.35;
  if (grayR > 0.70 && warmR < 0.18 && satM < 0.16) score -= 0.30;
  if (redR > 0.40 && texture < 0.08) score -= 0.95;
  if (woodR > 0.62 && texture < 0.07 && chromaR < 0.08) score -= 0.85;
  if (texture < 0.012 && warmR > 0.75 && paleR < 0.25) score -= 0.90;
  if (paleR > 0.28 && skyR < 0.15 && grayR < 0.55 && (chromaR > 0.02 || texture > 0.02 || warmR > 0.08)) score += 0.42;
  return score;
}

function downsample(data, width, height, size) {
  const out = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * width / size));
      const sy = Math.min(height - 1, Math.floor((y + 0.5) * height / size));
      const i = (sy * width + sx) * 4;
      const o = (y * size + x) * 3;
      out[o] = data[i];
      out[o + 1] = data[i + 1];
      out[o + 2] = data[i + 2];
    }
  }
  return out;
}

export function paint(kind, size = 80) {
  const data = new Uint8Array(size * size * 4);
  const set = (x, y, r, g, b) => {
    const i = (y * size + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (kind === "katsu") {
        if (x > 18 && x < 62 && y > 18 && y < 62) set(x, y, 210 + (x % 5) * 4, 150 + (y % 4) * 6, 40);
        else if (x > 10 && x < 70 && y > 10 && y < 70) set(x, y, 236, 232, 224);
        else set(x, y, 42, 36, 32);
      } else if (kind === "sushi") {
        if (y > 30 && y < 48) set(x, y, (Math.floor(x / 8) % 2 === 0) ? 232 : 246, (Math.floor(x / 8) % 2 === 0) ? 186 : 244, (Math.floor(x / 8) % 2 === 0) ? 170 : 236);
        else if (y >= 48) set(x, y, 244, 244, 238);
        else if ((x + y) % 17 === 0) set(x, y, 40, 130, 70);
        else set(x, y, 250, 248, 242);
      } else if (kind === "tofu") {
        if (x % 20 < 2 || y % 20 < 2) set(x, y, 186, 176, 150);
        else if ((x * 3 + y) % 23 === 0) set(x, y, 70, 140, 60);
        else set(x, y, 242, 240, 232);
      } else if (kind === "ramen") {
        const dx = x - 40, dy = y - 42, d2 = dx * dx + dy * dy;
        if (d2 < 900) {
          if (y % 4 === 0) set(x, y, 214, 168, 64);
          else if ((x * 2 + y) % 17 === 0) set(x, y, 186, 78, 68);
          else if ((x + y * 3) % 29 === 0) set(x, y, 64, 130, 62);
          else set(x, y, 236, 214, 168);
        } else if (d2 < 1300) set(x, y, 250, 248, 242);
        else set(x, y, 48, 42, 38);
      } else if (kind === "noren") {
        set(x, y, y < 14 ? 18 : 176, y < 14 ? 16 : 28, y < 14 ? 18 : 36);
      } else if (kind === "wood") {
        set(x, y, 148 + (y % 3), 96 + (y % 2), 52);
      } else if (kind === "sky") {
        set(x, y, y < 36 ? 150 : 170, y < 36 ? 190 : 170, y < 36 ? 230 : 168);
      } else {
        set(x, y, 210, 210, 208);
      }
    }
  }
  return { data, width: size, height: size };
}

/** 점수가 높은 음식을 고른다. 1번 사진에서 멈추지 않는다. */
export function chooseScored(rows, minScore = MIN_SCORE) {
  const scored = rows.filter((r) => r && r.uri && typeof r.score === "number").sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score < minScore) return null;
  if (scored.length > 1 && scored[1].score >= minScore && scored[0].score < 0.55 && scored[0].score < scored[1].score + 0.05) return null;
  return scored[0];
}
