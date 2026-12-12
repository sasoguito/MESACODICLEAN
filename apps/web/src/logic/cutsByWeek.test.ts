import assert from "node:assert/strict";
import test from "node:test";

import type { CashCutOut } from "../api/types.ts";
import { differencePill, groupCutsByWeek, mondayOfWeek } from "./cutsByWeek.ts";

const TZ = "America/Mexico_City";

function cut(partial: Partial<CashCutOut> & Pick<CashCutOut, "id" | "created_at" | "difference_cents">): CashCutOut {
  return {
    business_id: "b",
    day_session_id: "d",
    stall_id: "s1",
    expected_cash_cents: 1000,
    expected_codi_cents: 0,
    expected_card_cents: 0,
    counted_cash_cents: 1000 + partial.difference_cents,
    result: "ok",
    reason: null,
    closed_by_user_id: null,
    ...partial,
  };
}

test("mondayOfWeek: domingo cae en la semana del lunes anterior", () => {
  // 2026-12-06 es domingo CDMX → lunes 2026-11-30
  assert.equal(mondayOfWeek("2026-12-06", TZ), "2026-11-30");
  // 2026-12-07 lunes → mismo lunes
  assert.equal(mondayOfWeek("2026-12-07", TZ), "2026-12-07");
});

test("groupCutsByWeek agrupa domingo y lunes en semanas distintas", () => {
  const cuts = [
    // domingo 6 dic 23:00 CDMX = lunes 7 dic 05:00 UTC
    cut({ id: "1", created_at: "2026-12-07T05:00:00.000Z", difference_cents: -500 }),
    // lunes 7 dic 12:00 CDMX = lunes 7 dic 18:00 UTC
    cut({ id: "2", created_at: "2026-12-07T18:00:00.000Z", difference_cents: 200 }),
  ];
  const weeks = groupCutsByWeek(cuts, TZ, ["2026-12-06", "2026-12-07", "2026-12-08"]);
  assert.equal(weeks.length, 2);
  const weekOfSunday = weeks.find((w) => w.weekStartYmd === "2026-11-30");
  const weekOfMonday = weeks.find((w) => w.weekStartYmd === "2026-12-07");
  assert.ok(weekOfSunday);
  assert.ok(weekOfMonday);
  assert.equal(weekOfSunday!.cuts.length, 1);
  assert.equal(weekOfSunday!.shortCount, 1);
  assert.equal(weekOfSunday!.sumDifferenceCents, -500);
  assert.equal(weekOfMonday!.cuts.length, 1);
  assert.equal(weekOfMonday!.overCount, 1);
  assert.deepEqual(weekOfMonday!.daysWithoutCut, ["2026-12-08"]);
});

test("groupCutsByWeek incluye días con ventas aunque esa semana no tenga cortes", () => {
  const weeks = groupCutsByWeek([], TZ, ["2026-12-11"]);

  assert.equal(weeks.length, 1);
  assert.equal(weeks[0]?.weekStartYmd, "2026-12-07");
  assert.deepEqual(weeks[0]?.daysWithoutCut, ["2026-12-11"]);
});

test("Corte y Supervisar marcan 11 y 12 dic sin corte con corte del 10 dic", () => {
  const weeks = groupCutsByWeek(
    [cut({ id: "cut-10", created_at: "2026-12-10T18:00:00.000Z", difference_cents: 0 })],
    TZ,
    ["2026-12-10", "2026-12-11", "2026-12-12"],
  );
  const week = weeks.find((item) => item.weekStartYmd === "2026-12-07");

  assert.deepEqual(week?.daysWithoutCut, ["2026-12-11", "2026-12-12"]);
});

test("differencePill", () => {
  assert.deepEqual(differencePill(0), { label: "Cuadra", tone: "ok" });
  assert.equal(differencePill(-150).tone, "danger");
  assert.equal(differencePill(150).tone, "warn");
});
