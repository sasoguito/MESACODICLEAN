import {
  PHOTO_LONG_SIDE,
  PHOTO_MAX_DATA_URL_CHARS,
  isPhotoDataUrlTooHeavy,
  resizeForLongSide,
} from "./image.ts";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

assert(resizeForLongSide(640, 480)?.width === 320, "640x480 → ancho 320");
assert(resizeForLongSide(640, 480)?.height === 240, "640x480 → alto 240");
assert(resizeForLongSide(200, 200) === null, "ya cabe en 320");
assert(resizeForLongSide(100, 800)?.height === PHOTO_LONG_SIDE, "retrato: lado largo 320");
assert(resizeForLongSide(100, 800)?.width === 40, "retrato: escala ancho");

assert(isPhotoDataUrlTooHeavy("x".repeat(PHOTO_MAX_DATA_URL_CHARS)) === false, "exacto 40k ok");
assert(isPhotoDataUrlTooHeavy("x".repeat(PHOTO_MAX_DATA_URL_CHARS + 1)) === true, "40k+ rechaza");

console.log("ok");
