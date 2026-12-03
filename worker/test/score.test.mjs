import test from "node:test";
import assert from "node:assert/strict";
import { chooseScored, foodScoreFromRgba, paint, MIN_SCORE } from "../src/score.js";

test("food beats noren, wood, sky and a gray sign", () => {
  const scores = {};
  for (const kind of ["katsu", "sushi", "tofu", "ramen", "noren", "wood", "sky", "sign"]) {
    const im = paint(kind);
    scores[kind] = foodScoreFromRgba(im.data, im.width, im.height);
  }
  for (const kind of ["katsu", "sushi", "tofu", "ramen"]) {
    assert.ok(scores[kind] >= MIN_SCORE, kind + " " + scores[kind]);
  }
  for (const kind of ["noren", "wood", "sky", "sign"]) {
    assert.ok(scores[kind] < MIN_SCORE, kind + " " + scores[kind]);
  }
});

test("the first photo does not end the search", () => {
  const noren = foodScoreFromRgba(paint("noren").data, 80, 80);
  const katsu = foodScoreFromRgba(paint("katsu").data, 80, 80);
  const picked = chooseScored([
    { uri: "https://lh3.googleusercontent.com/noren", score: noren },
    { uri: "https://lh3.googleusercontent.com/katsu", score: katsu },
  ]);
  assert.equal(picked.uri.endsWith("/katsu"), true);
});

test("a close call near the threshold is dropped", () => {
  assert.equal(chooseScored([
    { uri: "https://example.test/a", score: 0.33 },
    { uri: "https://example.test/b", score: 0.31 },
  ]), null);
});
