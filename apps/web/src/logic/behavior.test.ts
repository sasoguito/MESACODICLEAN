import assert from "node:assert/strict";
import test from "node:test";

import { decideBootFailure } from "../auth/bootDecision.ts";
import { canSell, guideCta } from "./guide.ts";
import { formatCents, isDayOpen, normalizeMxPhone, pesosToCents } from "./money.ts";
import { rules } from "./rules.ts";
import { homeTitle, tabsFor } from "./tabs.ts";

test("pesosToCents / formatCents", () => {
  assert.equal(pesosToCents("18"), 1800);
  assert.equal(pesosToCents("$18.50"), 1850);
  assert.equal(pesosToCents("1.5"), 150);
  assert.equal(pesosToCents("1.234"), null);
  assert.equal(formatCents(4300), "$43.00");
  assert.equal(formatCents(123456), "$1,234.56");
});

test("normalizeMxPhone / isDayOpen", () => {
  assert.equal(normalizeMxPhone("55 1234 5678"), "+525512345678");
  assert.equal(normalizeMxPhone("123"), null);
  assert.equal(isDayOpen({ closed_at: null, status: "open" }), true);
  assert.equal(isDayOpen({ closed_at: "2026-01-01", status: "open" }), false);
});

test("canSell / guideCta", () => {
  assert.equal(canSell("owner", "solo"), true);
  assert.equal(canSell("owner", "colaborativo"), false);
  assert.equal(canSell("employee", "colaborativo", true), true);
  assert.equal(canSell("employee", "solo", false), false);
  assert.equal(guideCta(0).label, rules.guideZeroProducts);
  assert.equal(guideCta(0).href, "/productos");
  assert.equal(guideCta(2).href, "/vender");
});

test("tabsFor / homeTitle", () => {
  assert.equal(
    tabsFor("owner", "solo")
      .map((t) => t.label)
      .join(","),
    "Inicio,Vender,Productos,Ventas,Cuenta",
  );
  assert.equal(
    tabsFor("owner", "colaborativo")
      .map((t) => t.label)
      .join(","),
    "Supervisar,Productos,Ventas,Empleados,Cuenta",
  );
  assert.equal(
    tabsFor("employee", "solo")
      .map((t) => t.label)
      .join(","),
    "Vender,Fiados,Inventario,Mi Turno",
  );
  assert.equal(homeTitle("owner", "colaborativo"), "Supervisar");
});

test("decideBootFailure", () => {
  assert.equal(decideBootFailure({ status: 401, code: "HTTP_401" }, true).action, "clear_and_login");
  assert.equal(decideBootFailure({ status: 0, code: "RED" }, true).action, "use_cache");
  assert.equal(decideBootFailure({ status: 0, code: "RED" }, false).action, "offline_retry");
  assert.equal(decideBootFailure({ status: 0, code: "TIMEOUT" }, true).action, "use_cache");
  assert.equal(decideBootFailure({ status: 503, code: "HTTP_503" }, false).action, "offline_retry");
  assert.equal(decideBootFailure({ status: 503, code: "HTTP_503" }, true).action, "use_cache");
});

test("visual tokens used by cobro", () => {
  assert.equal(rules.cobrarHeight, 52);
  assert.equal(rules.codiHeight, 56);
  assert.equal(rules.codiColor, "#FF6B00");
  assert.equal(rules.cashQuick.length, 4);
  assert.equal(rules.canvas, "#FFFFFF");
  assert.equal(rules.ink, "#0F1115");
  assert.equal(rules.soft, "#F4F5F7");
});
