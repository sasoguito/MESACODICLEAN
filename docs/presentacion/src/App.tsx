import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  Banknote,
  Bell,
  Check,
  Clock,
  Coins,
  CreditCard,
  MessageCircle,
  Package,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
} from "lucide-react";

const sections = [
  "Portada",
  "Mi historia",
  "El cambio",
  "México en cifras",
  "El efectivo se acaba",
  "Qué es MESA",
  "Cómo vender",
  "Inventario real",
  "Cobrar",
  "Pago verificado",
  "Dueño y empleados",
  "WhatsApp del dueño",
  "Corte completo",
  "Demo de papas",
  "Por qué MESA",
];

const money = (n: number) => `$${n.toLocaleString("es-MX")}`;

const products = [
  { name: "Papas", price: 45, note: "La que más se vende" },
  { name: "Plátano", price: 45, note: "Dulce y rápido" },
  { name: "Chicharrones", price: 30, note: "Crujientes" },
] as const;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-safe-area-inset-root
      style={{
        boxSizing: "border-box",
        paddingTop: "var(--safe-area-inset-top)",
        minHeight: "100vh",
        background: "var(--cream)",
      }}
    >
      {children}
    </div>
  );
}

function SectionHead({
  no,
  title,
  kicker,
  light = false,
}: {
  no: string;
  title: string;
  kicker: string;
  light?: boolean;
}) {
  return (
    <div className="mb-6 sm:mb-8">
      <div
        className={`section-number text-xs sm:text-sm font-black ${
          light ? "text-white/70" : "text-brand"
        }`}
      >
        {no} · {kicker}
      </div>
      <h2
        className={`font-display text-[clamp(2rem,7vw,4.2rem)] leading-[0.95] tracking-tight mt-2 text-balance ${
          light ? "text-white" : "text-ink"
        }`}
      >
        {title}
      </h2>
    </div>
  );
}

function Pill({
  children,
  tone = "light",
}: {
  children: React.ReactNode;
  tone?: "light" | "dark" | "orange";
}) {
  const cls =
    tone === "dark"
      ? "bg-ink text-white"
      : tone === "orange"
        ? "bg-brand text-white"
        : "bg-white border border-ink/10 text-ink";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs sm:text-sm font-bold ${cls}`}
    >
      {children}
    </span>
  );
}

function ProductMark({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) {
  const tone =
    name === "Papas"
      ? "bg-[#FFE8CC] text-brand"
      : name === "Plátano"
        ? "bg-[#FFF3B0] text-[#8A6A00]"
        : "bg-[#FFE0D4] text-[#B54708]";
  return (
    <span
      className={`inline-grid h-11 w-11 place-items-center rounded-2xl text-lg font-black ${tone} ${className}`}
      aria-hidden
    >
      {name.charAt(0)}
    </span>
  );
}

export default function App() {
  const [active, setActive] = useState(0);
  const [cart, setCart] = useState<Record<string, number>>({
    Papas: 2,
    Plátano: 3,
    Chicharrones: 3,
  });
  const [demoTotal] = useState(45);
  const [demoPaid, setDemoPaid] = useState(50);
  const [payStatus, setPayStatus] = useState(0);
  const [mode, setMode] = useState<"Solo" | "Colaborativo">("Colaborativo");
  const [checkIn, setCheckIn] = useState("Llegué");
  const [counted, setCounted] = useState(1845);

  const total = useMemo(
    () => products.reduce((s, p) => s + (cart[p.name] || 0) * p.price, 0),
    [cart],
  );
  const demoChange = Math.max(0, demoPaid - demoTotal);
  const expected = 1980;
  const diff = counted - expected;
  const statuses = ["PENDIENTE", "VERIFICANDO", "PAGO REALIZADO CON ÉXITO"];

  const go = (i: number) => {
    setActive(i);
    document
      .getElementById(`seccion-${i + 1}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    const nodes = Array.from(
      { length: sections.length },
      (_, i) => document.getElementById(`seccion-${i + 1}`),
    ).filter(Boolean) as HTMLElement[];

    if (!nodes.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort(
            (a, b) =>
              Math.abs(a.boundingClientRect.top) -
              Math.abs(b.boundingClientRect.top),
          );
        const top = visible[0];
        if (!top?.target.id) return;
        const idx = Number(top.target.id.replace("seccion-", "")) - 1;
        if (!Number.isNaN(idx)) setActive(idx);
      },
      {
        rootMargin: "-25% 0px -55% 0px",
        threshold: [0, 0.25, 0.5, 1],
      },
    );

    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, []);

  return (
    <Shell>
      <header
        data-safe-area-sticky-top
        className="sticky z-40 border-b border-ink/10 bg-cream/95 backdrop-blur"
        style={{ top: "var(--safe-area-inset-top)" }}
      >
        <div className="mx-auto max-w-7xl px-3 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-brand text-white grid place-items-center font-display text-xl shrink-0">
              M
            </div>
            <div className="leading-none min-w-0">
              <p className="font-display font-black text-lg sm:text-xl truncate">
                MESA
              </p>
              <p className="text-[10px] sm:text-xs font-bold text-ink/55">
                Hackatón México 2026 · Pey + CoDi
              </p>
            </div>
          </div>
          <div className="hidden lg:flex items-center gap-1 text-sm font-bold">
            {["Qué es", "Vender", "Cobrar", "Corte"].map((x, i) => (
              <button
                key={x}
                onClick={() => go([5, 6, 8, 12][i])}
                className="px-3 py-2 rounded-full hover:bg-white"
              >
                {x}
              </button>
            ))}
          </div>
          <button
            onClick={() => go(13)}
            className="bg-ink text-white rounded-full px-4 py-2.5 text-sm font-black shrink-0"
          >
            Ver demo ↓
          </button>
        </div>
        <div className="overflow-x-auto no-scrollbar border-t border-ink/10">
          <nav
            className="flex gap-1 px-3 sm:px-6 py-2 w-max"
            aria-label="Secciones de la presentación"
          >
            {sections.map((s, i) => (
              <button
                key={s}
                onClick={() => go(i)}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                  active === i
                    ? "bg-brand text-white"
                    : "bg-white text-ink hover:bg-brandSoft"
                }`}
              >
                {i + 1}. {s}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 sm:px-6 pb-16 overflow-x-clip">
        {/* 1 PORTADA */}
        <section id="seccion-1" className="pt-5 sm:pt-8">
          <div className="relative overflow-hidden rounded-[2rem] bg-brand text-white p-5 sm:p-10 lg:p-14 pattern">
            <div className="relative grid lg:grid-cols-[1.35fr_.65fr] gap-8 items-end">
              <div>
                <div className="flex flex-wrap gap-2">
                  <Pill tone="dark">Hackatón México 2026</Pill>
                  <Pill tone="dark">Pey + CoDi</Pill>
                </div>
                <h1 className="font-display text-[clamp(3rem,10vw,7.2rem)] leading-[0.85] tracking-tight mt-6">
                  MESA
                  <br />
                  <span className="text-white/90">El POS que sí</span>
                  <br />
                  entiende al puesto.
                </h1>
                <p className="mt-6 max-w-2xl text-lg sm:text-2xl font-medium leading-snug text-white/95">
                  Vender, cobrar, controlar inventario y hacer corte — desde el
                  celular, sin códigos de barras y sin terminal.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <button
                    onClick={() => go(6)}
                    className="bg-ink text-white rounded-full px-6 py-3.5 font-black"
                  >
                    Cómo se vende en 10 segundos{" "}
                    <ArrowDown className="inline ml-1" size={18} />
                  </button>
                  <button
                    onClick={() => go(3)}
                    className="bg-white text-ink rounded-full px-6 py-3.5 font-black"
                  >
                    México en cifras
                  </button>
                </div>
              </div>
              <div className="bg-cream text-ink rounded-[1.5rem] p-5 rotate-1 card-shadow">
                <div className="flex justify-between items-center">
                  <span className="font-black">MESA REAL · HOY</span>
                  <span className="bg-green text-white text-xs font-bold px-2 py-1 rounded-full">
                    ABIERTA
                  </span>
                </div>
                <p className="font-display text-4xl sm:text-5xl mt-4 leading-tight">
                  2 papas
                  <br />+ 3 plátanos
                  <br />+ 3 chicharrones
                </p>
                <div className="border-t-2 border-dashed border-ink/20 mt-4 pt-3 flex justify-between text-xl font-black">
                  <span>Total</span>
                  <span>$315</span>
                </div>
                <p className="text-sm mt-2 text-ink/60 font-bold">
                  Sin buscar precios. Sin hacer cuentas a mano.
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-4 mt-3 sm:mt-4">
            {[
              ["10 seg", "para cobrar una venta"],
              ["Sin terminal", "solo tu celular"],
              ["Cambio exacto", "sin salir corriendo"],
            ].map(([a, b]) => (
              <div
                key={a}
                className="rounded-2xl bg-white p-3 sm:p-5 border border-ink/10"
              >
                <p className="font-display text-xl sm:text-3xl leading-none">
                  {a}
                </p>
                <p className="text-xs sm:text-sm mt-2 font-medium text-ink/70">
                  {b}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 2 HISTORIA */}
        <section id="seccion-2" className="pt-14 sm:pt-20">
          <SectionHead
            no="02"
            kicker="MI HISTORIA"
            title="Me pagaban $50 por papas de $45."
          />
          <div className="grid lg:grid-cols-5 gap-4">
            <div className="lg:col-span-3 bg-ink text-white rounded-[2rem] p-6 sm:p-9 pattern">
              <p className="font-display text-[clamp(1.7rem,4.5vw,3.2rem)] leading-[1.05]">
                No tenía cambio. Salía corriendo a buscar monedas. Regresaba sin
                nada.
              </p>
              <p className="mt-5 text-lg sm:text-xl leading-relaxed text-white/85">
                Cancelaba la venta. Y a veces el cliente dejaba los $50 y se iba.
                Yo me quedaba con una sensación horrible: había cobrado de más
                por no tener cambio.
              </p>
              <div className="mt-7 flex flex-wrap gap-2">
                <Pill tone="orange">Venta cancelada</Pill>
                <Pill tone="orange">Cliente incómodo</Pill>
                <Pill tone="orange">Dinero mal contado</Pill>
              </div>
            </div>
            <div className="lg:col-span-2 grid gap-4">
              {[
                ["$50", "lo que pagaba el cliente"],
                ["$45", "lo que costaban las papas"],
                ["$5", "el cambio que no existía"],
              ].map(([a, b]) => (
                <div
                  key={a}
                  className="bg-white rounded-[1.5rem] p-5 border border-ink/10 flex items-center justify-between gap-3"
                >
                  <span className="font-display text-5xl sm:text-6xl text-brand">
                    {a}
                  </span>
                  <span className="text-right font-bold max-w-[150px] text-ink/80">
                    {b}
                  </span>
                </div>
              ))}
              <div className="bg-brandSoft rounded-[1.5rem] p-5 font-black text-lg leading-snug border border-brand/15">
                Esa historia no es un detalle. Es el problema que MESA nació a
                resolver.
              </div>
            </div>
          </div>
        </section>

        {/* 3 CAMBIO */}
        <section id="seccion-3" className="pt-14 sm:pt-20">
          <SectionHead
            no="03"
            kicker="PROBLEMA DEL CAMBIO"
            title="Cambio es venta perdida."
          />
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-[2rem] p-5 sm:p-8 border border-ink/10">
              <h3 className="font-display text-2xl sm:text-3xl">
                Calcula el cambio, sin estrés
              </h3>
              <p className="mt-2 text-ink/65 font-medium">
                Total fijo de la demo: {money(demoTotal)}. Elige con cuánto paga
                el cliente.
              </p>
              <div className="mt-5 rounded-2xl bg-cream px-4 py-3 flex items-center justify-between border border-ink/5">
                <span className="font-bold text-sm">TOTAL DE LA VENTA</span>
                <span className="font-display text-3xl text-brand">
                  {money(demoTotal)}
                </span>
              </div>
              <label className="block mt-5 font-bold text-sm">
                El cliente paga con
              </label>
              <div className="flex flex-wrap gap-2 mt-2">
                {[50, 100, 200].map((v) => (
                  <button
                    key={v}
                    onClick={() => setDemoPaid(v)}
                    className={`rounded-full px-4 py-2 font-black border ${
                      demoPaid === v
                        ? "bg-ink text-white border-ink"
                        : "bg-white border-ink/15"
                    }`}
                  >
                    ${v}
                  </button>
                ))}
              </div>
              <div className="mt-6 bg-cream rounded-2xl p-5 flex justify-between items-end">
                <div>
                  <p className="text-sm font-bold">CAMBIO EXACTO</p>
                  <p className="font-display text-6xl text-brand">
                    {money(demoChange)}
                  </p>
                </div>
                <Coins size={48} className="text-brand" />
              </div>
              <p className="mt-3 text-sm font-bold text-green">
                Si el cliente paga {money(demoPaid)} por {money(demoTotal)},
                entregas {money(demoChange)} y no pierdes la venta.
              </p>
            </div>
            <div className="grid gap-4">
              <div className="rounded-[2rem] bg-brand text-white p-6 sm:p-8">
                <Banknote size={36} />
                <h3 className="font-display text-3xl mt-3">
                  Sin cambio, no hay venta.
                </h3>
                <p className="mt-2 text-lg text-white/90">
                  El puesto no pierde por el producto. Pierde por la moneda que
                  falta.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="bg-white p-5 rounded-3xl border border-ink/10">
                  <Clock className="text-brand" />
                  <p className="font-black mt-2 text-lg">Tiempo perdido</p>
                  <p className="text-sm mt-1 text-ink/70">
                    Salir a buscar cambio es dejar solo el puesto.
                  </p>
                </div>
                <div className="bg-white p-5 rounded-3xl border border-ink/10">
                  <Users className="text-brand" />
                  <p className="font-black mt-2 text-lg">Confianza perdida</p>
                  <p className="text-sm mt-1 text-ink/70">
                    Cobrar de más se siente mal, para ti y para el cliente.
                  </p>
                </div>
              </div>
              <div className="bg-ink text-white p-5 rounded-3xl">
                <p className="font-display text-2xl">
                  MESA convierte ese momento en un cobro claro:{" "}
                  <span className="text-brand">total, pago y cambio exacto.</span>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4 CIFRAS */}
        <section id="seccion-4" className="pt-14 sm:pt-20">
          <SectionHead
            no="04"
            kicker="MÉXICO EN CIFRAS"
            title="El país se mueve desde el puesto."
          />
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              [
                "95.4%",
                "de las unidades económicas son micronegocios de hasta 10 personas.",
                "INEGI · Censos Económicos 2024",
              ],
              [
                "64.3%",
                "de las unidades económicas son informales.",
                "INEGI · Censos Económicos 2024",
              ],
              [
                "25.4%",
                "del PIB en 2024 vino de la economía informal. Es el mayor registro.",
                "INEGI",
              ],
              [
                "85.2%",
                "de la población de 18 a 70 años usa efectivo como forma más frecuente para compras de hasta $500.",
                "ENIF 2024",
              ],
            ].map(([n, d, s]) => (
              <article
                key={n}
                className="bg-white rounded-[1.5rem] p-5 border border-ink/10 flex flex-col"
              >
                <p className="font-display text-5xl sm:text-6xl text-brand">
                  {n}
                </p>
                <p className="mt-3 font-bold leading-snug flex-1">{d}</p>
                <p className="mt-4 text-xs font-bold text-ink/50">{s}</p>
              </article>
            ))}
          </div>
          <div className="mt-4 bg-ink text-white rounded-[2rem] p-6 sm:p-8 grid md:grid-cols-2 gap-6 items-center">
            <div>
              <p className="text-brand font-black tracking-widest text-sm">
                INFORMALIDAD LABORAL
              </p>
              <p className="font-display text-[clamp(3rem,9vw,6rem)] leading-none mt-2">
                33.1 <span className="text-3xl">millones</span>
              </p>
              <p className="mt-3 text-xl text-white/90">
                de personas en informalidad: <b>55.1%</b> de la población
                ocupada en el 2T 2026.
              </p>
            </div>
            <div className="bg-white/10 rounded-2xl p-5">
              <p className="font-bold text-sm">FUENTES</p>
              <p className="mt-2 leading-relaxed text-white/90">
                INEGI · Censos Económicos 2024 · ENOE, 2T 2026 · ENIF 2024 ·
                Banco de México (Banxico).
              </p>
              <p className="mt-3 text-white/60 text-sm">
                MESA no inventa el problema: lo mide, lo nombra y lo resuelve
                desde el puesto.
              </p>
            </div>
          </div>
        </section>

        {/* 5 EFECTIVO */}
        <section id="seccion-5" className="pt-14 sm:pt-20">
          <SectionHead
            no="05"
            kicker="EL EFECTIVO SE ACABA"
            title="El efectivo ya no alcanza."
          />
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-[2rem] p-6 border border-ink/10">
              <p className="font-display text-6xl text-brand">85.2%</p>
              <p className="font-black text-xl mt-2">
                usa efectivo como forma más frecuente
              </p>
              <p className="mt-2 text-ink/70">
                de la población de 18 a 70 años, para compras de hasta $500
                (ENIF 2024). Pero el efectivo se acaba, no da cambio y no deja
                registro.
              </p>
            </div>
            <div className="bg-brandSoft rounded-[2rem] p-6 border border-brand/15">
              <p className="font-display text-5xl sm:text-6xl text-brand">
                38.0%
              </p>
              <p className="font-black text-xl mt-2">conoce CoDi</p>
              <p className="mt-2 text-ink/80">
                Y de esos, <b>12.8%</b> lo ha usado (ENIF 2024). Conocerlo no
                basta: falta que sea fácil en el momento de cobrar.
              </p>
            </div>
          </div>
          <div className="mt-4 rounded-[2rem] border border-dashed border-brand bg-brandSoft p-5 sm:p-6 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <p className="font-display text-2xl sm:text-3xl">
              El problema no es que la gente no quiera pagar digital.
            </p>
            <p className="font-bold text-ink/80 max-w-md">
              Es que cobrar digital en el puesto era complicado. MESA lo hace
              simple.
            </p>
          </div>
        </section>

        {/* 6 QUÉ ES */}
        <section id="seccion-6" className="pt-14 sm:pt-20">
          <SectionHead
            no="06"
            kicker="QUÉ ES MESA"
            title="Un POS general informal, desde tu celular."
          />
          <div className="grid md:grid-cols-3 gap-4">
            <div className="rounded-[2rem] bg-white p-6 border border-ink/10">
              <Smartphone size={38} className="text-brand" />
              <h3 className="font-display text-3xl mt-3">Sin terminal</h3>
              <p className="mt-2 text-ink/70">
                Tu celular ya es la caja. No compras equipo, no rentas nada.
              </p>
            </div>
            <div className="rounded-[2rem] bg-white p-6 border border-ink/10">
              <ScanLine size={38} className="text-brand" />
              <h3 className="font-display text-3xl mt-3">Sin códigos de barras</h3>
              <p className="mt-2 text-ink/70">
                Botones gigantes con tus productos. Tocas, sumas y cobras.
              </p>
            </div>
            <div className="rounded-[2rem] bg-white p-6 border border-ink/10">
              <Store size={38} className="text-green" />
              <h3 className="font-display text-3xl mt-3">Para el puesto real</h3>
              <p className="mt-2 text-ink/70">
                Papas, plátanos, chicharrones, dulces, lo que vendas. MESA se
                adapta a ti.
              </p>
            </div>
          </div>
          <div className="mt-4 bg-brandSoft rounded-[2rem] p-6 sm:p-8 border border-brand/10">
            <p className="font-display text-2xl sm:text-4xl leading-tight">
              MESA no es una app de oficina.{" "}
              <span className="text-brand">Es la mesa del puesto, digital.</span>
            </p>
            <p className="mt-3 text-lg text-ink/75">
              Vender, cobrar, inventario, empleados y corte, en un solo lugar.
            </p>
          </div>
        </section>

        {/* 7 VENDER */}
        <section id="seccion-7" className="pt-14 sm:pt-20">
          <SectionHead
            no="07"
            kicker="CÓMO FUNCIONA · VENDER"
            title="Vender en 10 segundos."
          />
          <div className="grid lg:grid-cols-[1fr_1.1fr] gap-4">
            <div className="bg-ink text-white rounded-[2rem] p-5 sm:p-7">
              <div className="flex justify-between gap-2">
                <span className="font-black">MESA REAL</span>
                <span className="text-brand font-bold">Botones gigantes</span>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-5">
                {products.map((p) => (
                  <button
                    key={p.name}
                    onClick={() =>
                      setCart((c) => ({
                        ...c,
                        [p.name]: (c[p.name] || 0) + 1,
                      }))
                    }
                    className="rounded-2xl bg-white text-ink p-3 sm:p-4 text-left hover:bg-brandSoft"
                  >
                    <ProductMark name={p.name} />
                    <span className="font-black block mt-2 text-sm sm:text-base leading-tight [overflow-wrap:anywhere]">
                      {p.name}
                    </span>
                    <span className="text-sm font-bold">{money(p.price)}</span>
                    <span className="block text-xs mt-1 text-ink/55">
                      Toca para agregar +
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-4 text-sm text-white/65">
                Prueba la mesa: toca un producto para agregarlo.
              </p>
              <div className="mt-3 flex gap-2 flex-wrap">
                <button
                  onClick={() =>
                    setCart({ Papas: 2, Plátano: 3, Chicharrones: 3 })
                  }
                  className="bg-white/15 rounded-full px-4 py-2 text-sm font-bold"
                >
                  Volver al ejemplo
                </button>
                <button
                  onClick={() => setCart({})}
                  className="bg-brand rounded-full px-4 py-2 text-sm font-bold"
                >
                  Limpiar mesa
                </button>
              </div>
            </div>
            <div className="bg-white rounded-[2rem] p-5 sm:p-7 border border-ink/10">
              <div className="flex justify-between items-center gap-2">
                <h3 className="font-display text-3xl">Carrito</h3>
                <span className="bg-brandSoft text-brand rounded-full px-3 py-1 font-black text-sm">
                  10 segundos
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {products
                  .filter((p) => cart[p.name])
                  .map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center justify-between gap-2 border-b border-ink/10 pb-3 min-w-0"
                    >
                      <div className="min-w-0 flex-1 flex items-start gap-2">
                        <ProductMark name={p.name} className="h-9 w-9 text-sm" />
                        <div className="min-w-0">
                          <p className="font-black text-sm sm:text-base leading-tight [overflow-wrap:anywhere]">
                            {p.name}
                          </p>
                          <p className="text-sm text-ink/55">{p.note}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          aria-label={`Quitar ${p.name}`}
                          onClick={() =>
                            setCart((c) => ({
                              ...c,
                              [p.name]: Math.max(0, (c[p.name] || 0) - 1),
                            }))
                          }
                          className="w-8 h-8 rounded-full bg-cream font-black"
                        >
                          −
                        </button>
                        <b>{cart[p.name]}</b>
                        <button
                          aria-label={`Agregar ${p.name}`}
                          onClick={() =>
                            setCart((c) => ({
                              ...c,
                              [p.name]: (c[p.name] || 0) + 1,
                            }))
                          }
                          className="w-8 h-8 rounded-full bg-ink text-white font-black"
                        >
                          +
                        </button>
                        <b className="w-14 text-right">
                          {money(p.price * cart[p.name])}
                        </b>
                      </div>
                    </div>
                  ))}
                {total === 0 && (
                  <p className="py-4 font-bold text-brand">
                    La mesa está vacía. Toca un producto para empezar.
                  </p>
                )}
              </div>
              <div className="mt-5 bg-cream rounded-2xl p-4 flex justify-between text-2xl font-black">
                <span>Total</span>
                <span>{money(total)}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-4 text-center text-sm font-bold">
                <span className="bg-cream rounded-xl py-3">1 · Toca</span>
                <span className="bg-cream rounded-xl py-3">2 · Suma</span>
                <span className="bg-brand text-white rounded-xl py-3">
                  3 · Cobra
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 8 INVENTARIO */}
        <section id="seccion-8" className="pt-14 sm:pt-20">
          <SectionHead
            no="08"
            kicker="INVENTARIO REAL"
            title="Tu inventario, como lo cuentas en el puesto."
          />
          <div className="grid md:grid-cols-3 gap-3">
            {[
              ["Papas", "Cajas 20 → piezas", "Quedan 34 piezas", "OK", "#16A34A"],
              [
                "Plátano",
                "Cajas 10 → piezas",
                "Quedan 12 piezas",
                "BAJO",
                "#FF6B00",
              ],
              [
                "Chicharrones",
                "Cajas 5 → piezas",
                "Quedan 9 piezas",
                "OK",
                "#16A34A",
              ],
            ].map(([name, conv, left, tag, color]) => (
              <article
                key={name}
                className="bg-white rounded-[1.5rem] p-5 border border-ink/10"
              >
                <div className="flex justify-between items-center">
                  <Package className="text-ink/50" />
                  <span
                    className="text-white text-xs font-black px-2 py-1 rounded-full"
                    style={{ background: color }}
                  >
                    {tag}
                  </span>
                </div>
                <h3 className="font-display text-2xl mt-3">{name}</h3>
                <p className="font-bold mt-1">{conv}</p>
                <p className="text-sm mt-1 text-ink/65">{left}</p>
              </article>
            ))}
          </div>
          <p className="mt-3 text-sm font-bold text-ink/55">
            Ejemplo alineado con la demo de venta: papas, plátano y chicharrones
            (sin productos extra).
          </p>
          <div className="grid sm:grid-cols-3 gap-3 mt-3">
            <div className="bg-brandSoft rounded-2xl p-5 border border-brand/10">
              <p className="font-black text-lg">Merma</p>
              <p className="text-sm mt-1 text-ink/70">
                Lo que se daña o se pierde también se registra. No desaparece en
                silencio.
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-ink/10">
              <p className="font-black text-lg">Gastos</p>
              <p className="text-sm mt-1 text-ink/70">
                Bolsas, hielo, pasaje, luz. El gasto del día queda anotado.
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-ink/10">
              <p className="font-black text-lg">Devoluciones</p>
              <p className="text-sm mt-1 text-ink/70">
                Si algo regresa, vuelve al inventario y queda claro en el corte.
              </p>
            </div>
          </div>
        </section>

        {/* 9 COBRAR */}
        <section id="seccion-9" className="pt-14 sm:pt-20">
          <SectionHead
            no="09"
            kicker="COBRAR"
            title="Cobra como te pague el cliente."
          />
          <div className="grid md:grid-cols-3 gap-4">
            <div className="bg-ink text-white rounded-[2rem] p-6 pattern">
              <QrCode size={42} className="text-brand" />
              <h3 className="font-display text-3xl mt-3">CoDi · Pey</h3>
              <p className="mt-2 text-white/85">
                El cliente escanea y paga. MESA verifica que el pago sí llegó.
              </p>
              <span className="inline-block mt-4 bg-brand text-white text-xs font-black px-3 py-1 rounded-full">
                PAGO DIGITAL
              </span>
            </div>
            <div className="bg-white rounded-[2rem] p-6 border border-ink/10">
              <CreditCard size={42} className="text-ink/40" />
              <h3 className="font-display text-3xl mt-3">Tarjeta</h3>
              <p className="mt-2 text-ink/70">
                Cobro con tarjeta desde el celular.
              </p>
              <span className="inline-block mt-4 bg-cream text-ink/70 text-xs font-black px-3 py-1 rounded-full border border-ink/10">
                PRÓXIMAMENTE
              </span>
            </div>
            <div className="bg-white rounded-[2rem] p-6 border border-ink/10">
              <Banknote size={42} className="text-green" />
              <h3 className="font-display text-3xl mt-3">Efectivo</h3>
              <p className="mt-2 text-ink/70">
                MESA calcula el cambio exacto. Ya no sales corriendo por
                monedas.
              </p>
              <p className="mt-4 bg-cream rounded-xl px-3 py-2 font-black text-sm sm:text-base">
                Pagas $50 · Total $45 · Cambio $5
              </p>
            </div>
          </div>
          <div className="mt-4 bg-ink text-white rounded-[2rem] p-6 sm:p-7 flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
            <div>
              <p className="text-brand font-black text-sm tracking-widest">
                CADA VENDEDOR, SU CUENTA
              </p>
              <p className="font-display text-2xl sm:text-3xl mt-1">
                Cada vendedor usa su API Key + CLABE.
              </p>
              <p className="mt-2 text-white/70">
                El dinero llega a quien vendió. Sin mezclar cuentas, sin
                confusiones.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="bg-white/10 rounded-full px-4 py-2 font-bold">
                API Key
              </span>
              <span className="bg-white/10 rounded-full px-4 py-2 font-bold">
                CLABE
              </span>
              <span className="bg-brand rounded-full px-4 py-2 font-bold">
                Por vendedor
              </span>
            </div>
          </div>
        </section>

        {/* 10 VERIFICADO */}
        <section id="seccion-10" className="pt-14 sm:pt-20">
          <SectionHead
            no="10"
            kicker="PAGO VERIFICADO"
            title="No adivines si ya pagaron."
          />
          <div className="grid lg:grid-cols-[1fr_1.2fr] gap-4">
            <div className="bg-white rounded-[2rem] p-6 border border-ink/10">
              <div className="flex items-center gap-3">
                <ShieldCheck className="text-green" size={34} />
                <h3 className="font-display text-3xl">Estado en vivo</h3>
              </div>
              <div className="mt-6 space-y-3">
                {statuses.map((s, i) => (
                  <button
                    key={s}
                    onClick={() => setPayStatus(i)}
                    className={`w-full text-left rounded-2xl px-4 py-4 font-black flex justify-between items-center gap-2 ${
                      payStatus === i
                        ? "bg-ink text-white"
                        : "bg-cream text-ink"
                    }`}
                  >
                    <span className="leading-tight">
                      {i + 1}. {s}
                    </span>
                    {payStatus === i && <Check className="shrink-0" />}
                  </button>
                ))}
              </div>
              <p className="mt-4 text-sm font-bold text-ink/55">
                Toca un estado para ver cómo se ve en el puesto.
              </p>
            </div>
            <div className="bg-brandSoft rounded-[2rem] p-6 sm:p-8 border border-brand/20">
              <p className="text-sm font-black tracking-widest text-brand">
                VENTA · PAPAS + PLÁTANO · $90
              </p>
              <p className="font-display text-4xl sm:text-5xl mt-3 leading-none">
                {statuses[payStatus]}
              </p>
              <p className="mt-4 text-lg leading-relaxed text-ink/80">
                {payStatus === 0
                  ? "Se generó el cobro. Estamos esperando al cliente."
                  : payStatus === 1
                    ? "El cliente pagó. MESA está confirmando con Pey."
                    : "El pago llegó. Puedes entregar el producto con tranquilidad."}
              </p>
              <div className="mt-6 bg-white rounded-2xl p-4 flex gap-3">
                <Bell className="text-brand shrink-0" />
                <p className="font-bold text-sm leading-snug">
                  La confirmación llega vía webhook de Pey. No es una captura de
                  pantalla: es verificación real.
                </p>
              </div>
              <p className="mt-4 font-bold">
                Si el pago no llega, la venta queda{" "}
                <span className="bg-white px-2 rounded border border-ink/10">
                  Por conciliar
                </span>
                . Nada se da por pagado.
              </p>
            </div>
          </div>
        </section>

        {/* 11 DUEÑO Y EMPLEADOS */}
        <section id="seccion-11" className="pt-14 sm:pt-20">
          <SectionHead
            no="11"
            kicker="DUEÑO Y EMPLEADOS"
            title="Solo o en equipo, tú mandas."
          />
          <div className="flex flex-wrap gap-2 mb-4">
            {(["Solo", "Colaborativo"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-full px-5 py-3 font-black ${
                  mode === m
                    ? "bg-ink text-white"
                    : "bg-white border border-ink/10"
                }`}
              >
                {m === "Solo" ? "Trabajo solo" : "Trabajo en equipo"}
              </button>
            ))}
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-[2rem] p-6 border border-ink/10">
              <h3 className="font-display text-3xl">
                {mode === "Solo" ? "Modo Solo" : "Modo Colaborativo"}
              </h3>
              <p className="mt-2 leading-relaxed text-ink/70">
                {mode === "Solo"
                  ? "Un puesto, una persona, todo en orden. Tú vendes, cobras y haces tu corte."
                  : "Cada empleado entra con su código. Sus ventas quedan a su nombre y tú ves todo."}
              </p>
              <div className="mt-5 bg-cream rounded-2xl p-4 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                <span className="font-black">Código del empleado</span>
                <span className="font-display text-2xl sm:text-3xl tracking-wide [overflow-wrap:anywhere]">
                  MESA-JUAN-XXXX
                </span>
              </div>
            </div>
            <div className="bg-ink text-white rounded-[2rem] p-6 pattern">
              <p className="font-black text-sm tracking-widest text-brand">
                CHECK-IN DEL DÍA
              </p>
              <h3 className="font-display text-3xl mt-2">¿Cómo llegas hoy?</h3>
              <div className="grid grid-cols-3 gap-2 mt-5">
                {["Llegué", "Voy tarde", "Hoy no voy"].map((v) => (
                  <button
                    key={v}
                    onClick={() => setCheckIn(v)}
                    className={`rounded-2xl py-4 px-2 font-black text-sm sm:text-base ${
                      checkIn === v
                        ? "bg-brand text-white"
                        : "bg-white/15 text-white"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <p className="mt-4 font-bold">
                Hoy marcaste: <span className="text-brand">{checkIn}</span>. El
                dueño lo ve al instante.
              </p>
            </div>
          </div>
        </section>

        {/* 12 WHATSAPP */}
        <section id="seccion-12" className="pt-14 sm:pt-20">
          <SectionHead
            no="12"
            kicker="WHATSAPP DEL DUEÑO"
            title="Todo el puesto, en tu WhatsApp."
          />
          <div className="grid lg:grid-cols-[1fr_1.1fr] gap-4">
            <div className="bg-green text-white rounded-[2rem] p-6 sm:p-8">
              <MessageCircle size={42} />
              <h3 className="font-display text-3xl mt-3">
                Alertas de todos los puestos
              </h3>
              <p className="mt-2 text-lg text-white/90">
                Si algo se agota, si un empleado no llega o si hay una venta por
                conciliar, te llega aviso.
              </p>
              <div className="mt-5 space-y-2">
                {[
                  "Producto agotado en Puesto 1",
                  "Empleado marcó: Voy tarde",
                  "Venta por conciliar",
                ].map((x) => (
                  <p
                    key={x}
                    className="bg-white text-ink rounded-xl px-4 py-3 font-bold text-sm"
                  >
                    {x}
                  </p>
                ))}
              </div>
            </div>
            <div className="bg-white rounded-[2rem] p-6 border border-ink/10">
              <h3 className="font-display text-3xl">Reporte diario y semanal</h3>
              <p className="mt-2 text-ink/70">
                Sin abrir hojas, sin pedir cuentas por mensaje.
              </p>
              <div className="mt-4 grid sm:grid-cols-2 gap-3">
                <div className="bg-cream p-4 rounded-2xl">
                  <p className="font-bold text-sm">REPORTE DIARIO · EJEMPLO</p>
                  <p className="font-display text-3xl mt-1">$1,980</p>
                  <p className="text-sm text-ink/65">
                    Ventas del día · cuadra con el corte
                  </p>
                </div>
                <div className="bg-cream p-4 rounded-2xl">
                  <p className="font-bold text-sm">REPORTE SEMANAL · EJEMPLO</p>
                  <p className="font-display text-3xl mt-1">$11,240</p>
                  <p className="text-sm text-ink/65">
                    La semana completa, clara
                  </p>
                </div>
              </div>
              <p className="mt-4 font-bold text-brand">
                El dueño no persigue la información. La información llega al
                dueño.
              </p>
            </div>
          </div>
        </section>

        {/* 13 CORTE */}
        <section id="seccion-13" className="pt-14 sm:pt-20">
          <SectionHead
            no="13"
            kicker="CORTE"
            title="El corte ESTÁ COMPLETO."
          />
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-ink text-white rounded-[2rem] p-6 sm:p-8">
              <p className="text-brand font-black text-sm tracking-widest">
                CUENTA TU DINERO
              </p>
              <p className="font-display text-4xl mt-3">
                ¿Cuánto contaste en caja?
              </p>
              <div className="flex flex-wrap gap-2 mt-5">
                {[1500, 1845, 1980, 2100].map((v) => (
                  <button
                    key={v}
                    onClick={() => setCounted(v)}
                    className={`rounded-full px-4 py-2 font-black ${
                      counted === v
                        ? "bg-brand text-white"
                        : "bg-white/15 text-white"
                    }`}
                  >
                    ${v.toLocaleString("es-MX")}
                  </button>
                ))}
              </div>
              <div className="mt-6 bg-white text-ink rounded-2xl p-5">
                <p className="font-bold text-sm">LO QUE CONTRASTE</p>
                <p className="font-display text-6xl">{money(counted)}</p>
              </div>
            </div>
            <div className="bg-white rounded-[2rem] p-6 sm:p-8 border border-ink/10">
              <div className="space-y-3 font-bold">
                <div className="flex justify-between gap-3">
                  <span>Esperado por MESA</span>
                  <span>{money(expected)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>Contado en caja</span>
                  <span>{money(counted)}</span>
                </div>
                <div className="border-t-2 border-dashed border-ink/15 pt-3 flex justify-between text-xl gap-3">
                  <span>Diferencia</span>
                  <span
                    className={
                      diff === 0
                        ? "text-green"
                        : diff > 0
                          ? "text-ink"
                          : "text-brand"
                    }
                  >
                    {diff === 0
                      ? "Exacto"
                      : `${diff > 0 ? "Sobrante" : "Faltante"} ${money(Math.abs(diff))}`}
                  </span>
                </div>
              </div>
              <div className="mt-6 rounded-2xl bg-cream p-4">
                <p className="font-black">El dueño cuenta, MESA compara.</p>
                <p className="text-sm mt-1 text-ink/70">
                  No es un número a ciegas: es esperado contra contado, con
                  faltante o sobrante claro.
                </p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Pill>Ventas</Pill>
                <Pill>Gastos</Pill>
                <Pill>Merma</Pill>
                <Pill>Devoluciones</Pill>
              </div>
            </div>
          </div>
        </section>

        {/* 14 DEMO */}
        <section id="seccion-14" className="pt-14 sm:pt-20">
          <SectionHead
            no="14"
            kicker="DEMO · PAPAS"
            title="La mesa de papas, en vivo."
          />
          <div className="grid lg:grid-cols-[1.2fr_.8fr] gap-4">
            <div className="bg-brand text-white rounded-[2rem] p-6 sm:p-8 pattern">
              <div className="flex flex-wrap justify-between gap-3">
                <span className="font-black">MENÚ DEL PUESTO</span>
                <span className="bg-white text-ink rounded-full px-3 py-1 text-xs font-black">
                  MESA · 2 NIVELES
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 mt-5">
                {[
                  ["Papas", "$45"],
                  ["Plátano", "$45"],
                  ["Chicharrones", "$30"],
                ].map(([n, p]) => (
                  <div
                    key={n}
                    className="bg-white text-ink rounded-2xl p-4 text-center"
                  >
                    <ProductMark name={n} className="mx-auto" />
                    <p className="font-black mt-2">{n}</p>
                    <p className="font-display text-2xl">{p}</p>
                  </div>
                ))}
              </div>
              <div className="mt-5 bg-ink rounded-2xl p-4 flex flex-col sm:flex-row sm:justify-between gap-2">
                <span className="font-bold">Bolsas</span>
                <span className="font-black">3 en 3 · listas para entregar</span>
              </div>
              <p className="mt-5 text-white/90 font-medium leading-relaxed">
                Video del puesto: pendiente de link público (YouTube / Drive).
                Aquí queda la demo interactiva de la mesa.
              </p>
            </div>
            <div className="bg-white rounded-[2rem] p-6 border border-ink/10">
              <p className="font-black text-sm tracking-widest text-brand">
                LA MESA REAL
              </p>
              <p className="font-display text-3xl mt-2">
                Dos niveles, todo a la mano.
              </p>
              <p className="mt-3 leading-relaxed text-ink/70">
                Arriba lo que se vende. Abajo lo que respalda. Las bolsas 3 en 3
                no son decoración: son velocidad para despachar.
              </p>
              <div className="mt-5 space-y-3">
                {[
                  ["Nivel 1", "Producto listo para vender"],
                  ["Nivel 2", "Respaldo y bolsas"],
                  ["Bolsas 3 en 3", "Despacho rápido"],
                ].map(([a, b]) => (
                  <div
                    key={a}
                    className="flex justify-between gap-3 border-b border-ink/10 pb-3"
                  >
                    <b>{a}</b>
                    <span className="text-right text-sm text-ink/70">{b}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 15 POR QUÉ */}
        <section id="seccion-15" className="pt-14 sm:pt-20">
          <div className="rounded-[2rem] bg-ink text-white p-6 sm:p-10 pattern overflow-hidden">
            <SectionHead
              no="15"
              kicker="POR QUÉ MESA SÍ FUNCIONA"
              title="Porque nació en el puesto."
              light
            />
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                ["SIMPLE", "Botones grandes, sin códigos, sin cursos."],
                ["RÁPIDO", "Una venta en 10 segundos."],
                [
                  "REAL",
                  "Inventario, merma, gastos y corte como en la vida real.",
                ],
                ["DESDE EL PUESTO", "Tu celular es tu caja. Sin terminal."],
              ].map(([a, b]) => (
                <div key={a} className="bg-white text-ink rounded-2xl p-5">
                  <p className="font-display text-2xl text-brand">{a}</p>
                  <p className="mt-2 font-bold leading-snug">{b}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 flex flex-col md:flex-row md:items-end justify-between gap-5">
              <p className="font-display text-[clamp(2rem,6vw,4rem)] leading-[0.95] max-w-3xl">
                MESA es el POS que sí entiende al puesto.
              </p>
              <button
                onClick={() => go(0)}
                className="bg-brand text-white rounded-full px-6 py-4 font-black shrink-0"
              >
                Volver a la portada ↑
              </button>
            </div>
          </div>
        </section>

        <footer className="mt-12 border-t border-ink/10 pt-6 flex flex-col sm:flex-row justify-between gap-3 text-sm font-bold">
          <p>MESA · Hackatón México 2026 · Pey + CoDi</p>
          <div className="flex flex-col sm:items-end gap-2">
            <p className="text-ink/55">
              Fuentes: INEGI · ENOE · ENIF 2024 · Banxico
            </p>
            <a
              href="https://github.com/sasoguito/MESACODICLEAN"
              target="_blank"
              rel="noreferrer"
              className="text-brand underline"
            >
              Código fuente en GitHub
            </a>
          </div>
        </footer>
      </main>
    </Shell>
  );
}
