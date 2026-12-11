import assert from "node:assert/strict";
import test from "node:test";

import { dedupeNotifications, notificationDedupeKey } from "./notificationsDedupe.ts";

function note(
  partial: Partial<{
    id: string;
    trigger: string;
    title: string;
    body: string;
    created_at: string;
  }> = {},
) {
  return {
    id: partial.id ?? "1",
    trigger: partial.trigger ?? "stock_out",
    title: partial.title ?? "Se acabaron Papas",
    body: partial.body ?? "Papas en Puesto Centro",
    created_at: partial.created_at ?? "2026-12-11T12:00:00.000Z",
  };
}

test("notificationDedupeKey une trigger + title + body", () => {
  assert.equal(
    notificationDedupeKey(note()),
    "stock_out\u0000Se acabaron Papas\u0000Papas en Puesto Centro",
  );
});

test("dedupeNotifications conserva el más reciente en ventana de 5 min", () => {
  const older = note({ id: "a", created_at: "2026-12-11T12:00:00.000Z" });
  const newer = note({ id: "b", created_at: "2026-12-11T12:03:00.000Z" });
  const other = note({
    id: "c",
    title: "Se acabaron Chicharrones",
    body: "Chicharrones en Puesto Norte",
    created_at: "2026-12-11T12:02:00.000Z",
  });
  assert.deepEqual(
    dedupeNotifications([older, newer, other]).map((item) => item.id),
    ["b", "c"],
  );
});

test("dedupeNotifications no une avisos fuera de la ventana", () => {
  const first = note({ id: "a", created_at: "2026-12-11T12:00:00.000Z" });
  const later = note({ id: "b", created_at: "2026-12-11T12:10:00.000Z" });
  assert.deepEqual(
    dedupeNotifications([first, later]).map((item) => item.id),
    ["b", "a"],
  );
});
