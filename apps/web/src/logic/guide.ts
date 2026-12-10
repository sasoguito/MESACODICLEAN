import { rules } from "./rules.ts";

export function guideCta(productCount: number): { label: string; href: "/productos" | "/vender" } {
  if (productCount <= 0) {
    return { label: rules.guideZeroProducts, href: "/productos" };
  }
  return { label: rules.guideHasProducts, href: "/vender" };
}

export type GuideStep = {
  key: "product" | "pey" | "sale";
  title: string;
  done: boolean;
  href: "/productos" | "/pey" | "/vender";
};

/** Guía de 3 pasos: Producto → Cuenta Pey → Primera venta. */
export function guideSteps(input: {
  productCount: number;
  peyReady: boolean;
  salesCount: number;
}): GuideStep[] {
  return [
    {
      key: "product",
      title: "Registrar primer producto",
      done: input.productCount > 0,
      href: "/productos",
    },
    {
      key: "pey",
      title: "Conectar cuenta Pey",
      done: input.peyReady,
      href: "/pey",
    },
    {
      key: "sale",
      title: "Hacer primera venta",
      done: input.salesCount > 0,
      href: "/vender",
    },
  ];
}

export function canSell(role: string, mode: string, employeeCanSell = true): boolean {
  if (role === "owner" && mode === "colaborativo") return false;
  if (role === "employee") return employeeCanSell;
  return role === "owner" && mode === "solo";
}

export function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed[0]!.toUpperCase() : "?";
}
