export type TabDef = {
  name: string;
  href: "/" | "/vender" | "/productos" | "/ventas" | "/cuenta" | "/empleados" | "/fiados" | "/inventario" | "/mi-turno";
  label: string;
  sf: string;
};

export function tabsFor(role: string, mode: string): TabDef[] {
  if (role === "employee") {
    return [
      { name: "vender", href: "/vender", label: "Vender", sf: "cart.fill" },
      { name: "fiados", href: "/fiados", label: "Fiados", sf: "book.closed.fill" },
      { name: "inventario", href: "/inventario", label: "Inventario", sf: "shippingbox.fill" },
      { name: "mi-turno", href: "/mi-turno", label: "Mi Turno", sf: "clock.fill" },
    ];
  }
  if (mode === "colaborativo") {
    return [
      { name: "index", href: "/", label: "Supervisar", sf: "chart.bar.fill" },
      { name: "productos", href: "/productos", label: "Productos", sf: "square.grid.2x2.fill" },
      { name: "ventas", href: "/ventas", label: "Ventas", sf: "receipt" },
      { name: "empleados", href: "/empleados", label: "Empleados", sf: "person.2.fill" },
      { name: "cuenta", href: "/cuenta", label: "Cuenta", sf: "person.fill" },
    ];
  }
  return [
    { name: "index", href: "/", label: "Inicio", sf: "house.fill" },
    { name: "vender", href: "/vender", label: "Vender", sf: "cart.fill" },
    { name: "productos", href: "/productos", label: "Productos", sf: "square.grid.2x2.fill" },
    { name: "ventas", href: "/ventas", label: "Ventas", sf: "receipt" },
    { name: "cuenta", href: "/cuenta", label: "Cuenta", sf: "person.fill" },
  ];
}

export function homeTitle(role: string, mode: string): string {
  if (role === "owner" && mode === "colaborativo") return "Supervisar";
  return "Inicio";
}
