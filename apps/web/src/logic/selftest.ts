import { canSell, guideCta } from "./guide.ts";
import { formatCents, isDayOpen, normalizeMxPhone, pesosToCents } from "./money.ts";
import { rules } from "./rules.ts";
import { homeTitle, tabsFor } from "./tabs.ts";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

assert(guideCta(0).label === rules.guideZeroProducts, "guia vacia");
assert(guideCta(0).href === "/productos", "guia va a productos");
assert(guideCta(2).label === rules.guideHasProducts, "guia con productos");
assert(guideCta(2).href === "/vender", "guia va a vender");
assert(canSell("owner", "solo") === true, "solo vende");
assert(canSell("owner", "colaborativo") === false, "colaborativo no vende");
assert(canSell("employee", "colaborativo", true) === true, "empleado vende");
assert(canSell("employee", "solo", false) === false, "empleado sin permiso");
assert(pesosToCents("18") === 1800, "pesos enteros");
assert(pesosToCents("$18.50") === 1850, "pesos con signo");
assert(pesosToCents("1.5") === 150, "un decimal");
assert(pesosToCents("1.234") === null, "tres decimales");
assert(formatCents(4300) === "$43.00", "formato");
assert(formatCents(123456) === "$1,234.56", "miles");
assert(normalizeMxPhone("55 1234 5678") === "+525512345678", "telefono");
assert(normalizeMxPhone("123") === null, "telefono corto");
assert(isDayOpen({ closed_at: null, status: "open" }) === true, "dia abierto");
assert(isDayOpen({ closed_at: "2026-01-01", status: "open" }) === false, "dia cerrado");
assert(rules.cobrarHeight === 52 && rules.codiHeight === 56, "altura");
assert(rules.codiColor === "#FF6B00", "codi");
assert(tabsFor("owner", "solo").map((t) => t.label).join(",") === "Inicio,Vender,Productos,Ventas,Cuenta", "tabs solo");
assert(
  tabsFor("owner", "colaborativo").map((t) => t.label).join(",") === "Supervisar,Productos,Ventas,Empleados,Cuenta",
  "tabs colaborativo",
);
assert(tabsFor("employee", "solo").map((t) => t.label).join(",") === "Vender,Fiados,Inventario,Mi Turno", "tabs empleado");
assert(homeTitle("owner", "colaborativo") === "Supervisar", "titulo supervisar");
assert(rules.cashQuick.length === 4, "denominaciones");

console.log("ok");
