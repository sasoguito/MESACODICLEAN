export type TabIcon =
  | "home"
  | "cart"
  | "grid"
  | "receipt"
  | "person"
  | "people"
  | "stats"
  | "book"
  | "cube"
  | "time";

export type TabDef = {
  name: string;
  href: "/" | "/vender" | "/productos" | "/ventas" | "/cuenta" | "/empleados" | "/fiados" | "/inventario" | "/mi-turno";
  label: string;
  icon: TabIcon;
};

export function tabsFor(role: string, mode: string): TabDef[] {
  if (role === "employee") {
    return [
      { name: "vender", href: "/vender", label: "Vender", icon: "cart" },
      { name: "fiados", href: "/fiados", label: "Fiados", icon: "book" },
      { name: "inventario", href: "/inventario", label: "Inventario", icon: "cube" },
      { name: "mi-turno", href: "/mi-turno", label: "Mi Turno", icon: "time" },
    ];
  }
  if (mode === "colaborativo") {
    return [
      { name: "index", href: "/", label: "Supervisar", icon: "stats" },
      { name: "productos", href: "/productos", label: "Productos", icon: "grid" },
      { name: "ventas", href: "/ventas", label: "Ventas", icon: "receipt" },
      { name: "empleados", href: "/empleados", label: "Empleados", icon: "people" },
      { name: "cuenta", href: "/cuenta", label: "Cuenta", icon: "person" },
    ];
  }
  return [
    { name: "index", href: "/", label: "Inicio", icon: "home" },
    { name: "vender", href: "/vender", label: "Vender", icon: "cart" },
    { name: "productos", href: "/productos", label: "Productos", icon: "grid" },
    { name: "ventas", href: "/ventas", label: "Ventas", icon: "receipt" },
    { name: "cuenta", href: "/cuenta", label: "Cuenta", icon: "person" },
  ];
}

export function homeTitle(role: string, mode: string): string {
  if (role === "owner" && mode === "colaborativo") return "Supervisar";
  return "Inicio";
}
