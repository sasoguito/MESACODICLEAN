import assert from "node:assert/strict";
import test from "node:test";

import {
  PHOTO_LONG_SIDE,
  PHOTO_MAX_DATA_URL_CHARS,
  isPhotoDataUrlTooHeavy,
  resizeForLongSide,
} from "./image.ts";

test("resizeForLongSide escala al lado largo 320", () => {
  assert.deepEqual(resizeForLongSide(640, 480), { width: 320, height: 240 });
  assert.equal(resizeForLongSide(200, 200), null);
  assert.deepEqual(resizeForLongSide(100, 800), { width: 40, height: PHOTO_LONG_SIDE });
});

test("isPhotoDataUrlTooHeavy respeta 40k", () => {
  assert.equal(isPhotoDataUrlTooHeavy("x".repeat(PHOTO_MAX_DATA_URL_CHARS)), false);
  assert.equal(isPhotoDataUrlTooHeavy("x".repeat(PHOTO_MAX_DATA_URL_CHARS + 1)), true);
});
