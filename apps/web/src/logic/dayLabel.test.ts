import assert from "node:assert/strict";
import test from "node:test";

import { formatDayLabel, reportBoundsMatchMx } from "./dayLabel.ts";
import { dayBoundsIso, mxYmd } from "./salesPeriod.ts";

test("formatDayLabel muestra día corto en español", () => {
  const label = formatDayLabel("2026-12-10");
  assert.match(label, /jue/);
  assert.match(label, /10/);
  assert.match(label, /dic/);
  assert.doesNotMatch(label, /2026/);
});

test("reportBoundsMatchMx exige start/end del día México", () => {
  const ymd = "2026-12-10";
  const bounds = dayBoundsIso(ymd);
  assert.equal(reportBoundsMatchMx({ start: bounds.fromIso, end: bounds.toIso }, ymd), true);
  assert.equal(reportBoundsMatchMx({ start: bounds.fromIso, end: bounds.toIso }, "2026-12-11"), false);
  assert.equal(reportBoundsMatchMx(null, ymd), false);
  assert.equal(reportBoundsMatchMx({ start: null, end: null }, ymd), false);
});

test("a las 23:30 México, mxYmd aún es el día local (UTC ya mañana)", () => {
  // 2026-12-10 23:30 CST = 2026-12-11 05:30 UTC
  const localEvening = new Date("2026-12-11T05:30:00.000Z");
  assert.equal(mxYmd(localEvening), "2026-12-10");
  const utcYmd = localEvening.toISOString().slice(0, 10);
  assert.equal(utcYmd, "2026-12-11");
  assert.notEqual(mxYmd(localEvening), utcYmd);
});
