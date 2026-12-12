import assert from "node:assert/strict";
import test from "node:test";

import { attendanceStatusLabel, formatAttendanceTime } from "./attendanceLabel.ts";

test("attendanceStatusLabel maps present/late", () => {
  assert.equal(attendanceStatusLabel("present"), "A tiempo");
  assert.equal(attendanceStatusLabel("late"), "Tarde");
  assert.equal(attendanceStatusLabel("absent"), "Falta");
});

test("formatAttendanceTime uses es-MX clock", () => {
  assert.match(formatAttendanceTime("2026-03-15T18:30:00.000Z"), /^\d{2}:\d{2}$/);
});
