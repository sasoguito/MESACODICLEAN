import { rules } from "./rules.ts";

export function guideCta(productCount: number): { label: string; href: "/productos" | "/vender" } {
  if (productCount <= 0) {
    return { label: rules.guideZeroProducts, href: "/productos" };
  }
  return { label: rules.guideHasProducts, href: "/vender" };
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
