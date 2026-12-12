import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Switch, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type {
  DaySessionOut,
  EmployeeOut,
  NotificationOut,
  PeyOnboardingStatus,
  StallOut,
  WhatsAppStatusOut,
} from "@/api/types";
import { useSession } from "@/auth/session";
import { AccountSecuritySheet } from "@/features/account/AccountSecuritySheet";
import { EditProfileSheet } from "@/features/account/EditProfileSheet";
import { hapticError, hapticLight, hapticSuccess } from "@/logic/haptics";
import { isDayOpen } from "@/logic/money";
import { codiReadiness, PEY_PENDING_CLABE_BANNER, peyPhaseSummary } from "@/logic/codiReadiness";
import { refreshClabeThenOnboarding } from "@/logic/peyRefresh";
import { maskEmployeeCode } from "@/logic/maskSecret";
import { canChangeMode } from "@/logic/modeRules";
import { dedupeNotifications } from "@/logic/notificationsDedupe";
import { validateStallForm } from "@/logic/stallForm";
import { canDeactivateStall } from "@/logic/stallRules";
import { filterResolvedStockAlerts } from "@/logic/stockAlertFilter";
import { WHATSAPP_TESTED_LABEL, loadWhatsAppPrefs } from "@/logic/whatsappPrefs";
import { Pill } from "@/ui/Pill";
import { Sheet } from "@/ui/Sheet";
import { Toast } from "@/ui/Toast";
import { ActionButton, Avatar, Banner, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[12] }}>
      <Text style={[typography.caption, { color: color.muted, textTransform: "uppercase", letterSpacing: 0.6 }]}>
        {title}
      </Text>
      <View
        style={{
          borderWidth: 1,
          borderColor: color.line,
          borderRadius: radius.card,
          padding: space[16],
          gap: space[12],
          backgroundColor: color.bg,
        }}>
        {children}
      </View>
    </View>
  );
}

export default function AccountScreen() {
  const { profile, refreshProfile, applyBusiness, signOut } = useSession();
  const [onboarding, setOnboarding] = useState<PeyOnboardingStatus | null>(null);
  const [whatsapp, setWhatsapp] = useState<WhatsAppStatusOut | null>(null);
  const [localTested, setLocalTested] = useState(false);
  const [notes, setNotes] = useState<NotificationOut[]>([]);
  const [mode, setMode] = useState(profile?.business.mode ?? "solo");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [employees, setEmployees] = useState<EmployeeOut[]>([]);
  const [openSessions, setOpenSessions] = useState<DaySessionOut[]>([]);
  const [togglingStallId, setTogglingStallId] = useState<string | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<StallOut | null>(null);
  const [deactivateWarnings, setDeactivateWarnings] = useState<string[]>([]);
  const [modeConfirm, setModeConfirm] = useState<{
    title: string;
    message: string;
    warnings: string[];
  } | null>(null);
  const [modeBlock, setModeBlock] = useState<{ reason: string; goToEmployees: boolean } | null>(null);
  const [employeesLoadFailed, setEmployeesLoadFailed] = useState(false);
  const [savingMode, setSavingMode] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [productCount, setProductCount] = useState(0);
  const [confirmSeed, setConfirmSeed] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [addStallOpen, setAddStallOpen] = useState(false);
  const [stallName, setStallName] = useState("");
  const [stallAddress, setStallAddress] = useState("");
  const [stallFormError, setStallFormError] = useState("");
  const [savingStall, setSavingStall] = useState(false);
  const [peyLoadError, setPeyLoadError] = useState(false);
  const [employeeCodeVisible, setEmployeeCodeVisible] = useState(false);

  const load = useCallback(() => {
    if (!profile || profile.user.role !== "owner") return undefined;
    let alive = true;
    Promise.all([
      refreshClabeThenOnboarding()
        .then((status) => ({ ok: true as const, status }))
        .catch(() => ({ ok: false as const, status: null })),
      mesa.whatsapp().catch(() => null),
      mesa.notifications().catch(() => ({ items: [] as NotificationOut[] })),
      loadWhatsAppPrefs(),
      mesa.stalls().catch(() => [] as StallOut[]),
      mesa.employees()
        .then((list) => ({ ok: true as const, list }))
        .catch(() => ({ ok: false as const, list: [] as EmployeeOut[] })),
      mesa.sessions().catch(() => [] as DaySessionOut[]),
      mesa.products().catch(() => []),
      mesa.stock().catch(() => []),
    ])
      .then(
        ([
          peyResult,
          waStatus,
          inbox,
          prefs,
          stallList,
          employeeResult,
          sessionList,
          productList,
          stockList,
        ]) => {
        if (!alive) return;
        if (peyResult.ok) {
          setOnboarding(peyResult.status);
          setPeyLoadError(false);
          void refreshProfile().catch(() => undefined);
        } else {
          setPeyLoadError(true);
        }
        if (waStatus) setWhatsapp(waStatus);
        // El API puede repetir el mismo aviso de stock; dedupe + oculta resueltos.
        setNotes(
          filterResolvedStockAlerts(dedupeNotifications(inbox.items), {
            products: productList,
            stockLevels: stockList,
          }).slice(0, 5),
        );
        setLocalTested(prefs.tested);
        setStalls(stallList);
        setEmployees(employeeResult.list);
        setEmployeesLoadFailed(!employeeResult.ok);
        setOpenSessions(sessionList);
        setProductCount(productList.length);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudo leer la cuenta.");
      });
    return () => {
      alive = false;
    };
  }, [profile, refreshProfile]);

  useFocusEffect(load);

  const orderedStalls = useMemo(() => {
    return [...stalls].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name));
  }, [stalls]);

  if (!profile) return null;

  async function commitMode(nextMode: string) {
    if (savingMode) return;
    setSavingMode(true);
    setError("");
    try {
      // TODO(backend): validar la regla Solo↔Colaborativo también en el servidor.
      await mesa.updateBusiness({ mode: nextMode });
      await refreshProfile();
      setMode(nextMode as "solo" | "colaborativo");
      setModeConfirm(null);
      setModeBlock(null);
      setNotice(nextMode === "colaborativo" ? "Ahora solo supervisas." : "Modo Solo: puedes vender.");
      void hapticLight();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cambiar el modo.");
      void hapticError();
    } finally {
      setSavingMode(false);
    }
  }

  async function saveMode() {
    if (!profile) return;
    setError("");
    setModeBlock(null);
    setModeConfirm(null);
    const current = profile.business.mode;
    if (current === mode) {
      setNotice("Ese ya es el modo actual.");
      return;
    }

    let freshEmployees: EmployeeOut[];
    try {
      freshEmployees = await mesa.employees();
      setEmployees(freshEmployees);
      setEmployeesLoadFailed(false);
    } catch {
      setEmployeesLoadFailed(true);
      setError("No se pudieron cargar los empleados. Revisa la red.");
      void hapticError();
      return;
    }

    const hasOwnOpenSession = openSessions.some(isDayOpen);
    const check = canChangeMode({
      current,
      next: mode,
      employees: freshEmployees,
      hasOwnOpenSession,
    });

    if (!check.ok) {
      setModeBlock({
        reason: check.reason,
        goToEmployees: Boolean(check.goToEmployees),
      });
      void hapticError();
      return;
    }

    if (check.needsConfirm) {
      setModeConfirm({
        title: check.title,
        message: check.message,
        warnings: check.warnings,
      });
      return;
    }

    await commitMode(mode);
  }

  async function seed() {
    if (seeding) return;
    setSeeding(true);
    setError("");
    try {
      await mesa.seedDemo();
      await mesa.cleanupCatalog().catch(() => null);
      const list = await mesa.products().catch(() => []);
      setProductCount(list.length);
      setConfirmSeed(false);
      setNotice("Catálogo demo listo (limpia productos de prueba).");
      void hapticSuccess();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar el demo.");
      void hapticError();
    } finally {
      setSeeding(false);
    }
  }

  function openAddStall() {
    setStallName("");
    setStallAddress("");
    setStallFormError("");
    setAddStallOpen(true);
  }

  async function saveStall() {
    if (savingStall) return;
    const check = validateStallForm({
      name: stallName,
      address: stallAddress,
      activeNames: stalls.filter((item) => item.is_active).map((item) => item.name),
    });
    if (!check.ok) {
      setStallFormError(check.error);
      return;
    }
    setSavingStall(true);
    setStallFormError("");
    setError("");
    try {
      await mesa.createStall({ name: check.name, address: check.address });
      const list = await mesa.stalls();
      setStalls(list);
      setAddStallOpen(false);
      setNotice("Puesto agregado");
      void hapticSuccess();
    } catch (err) {
      setStallFormError(err instanceof ApiError ? err.message : "No se pudo crear el puesto.");
      void hapticError();
    } finally {
      setSavingStall(false);
    }
  }

  async function applyStallActive(stall: StallOut, next: boolean) {
    if (togglingStallId) return;
    setError("");
    setTogglingStallId(stall.id);
    try {
      const updated = await mesa.updateStall(stall.id, { is_active: next });
      setStalls((list) => list.map((item) => (item.id === updated.id ? updated : item)));
      setNotice(next ? `${updated.name} está activo.` : `${updated.name} quedó inactivo.`);
      void hapticLight();
      setPendingDeactivate(null);
      setDeactivateWarnings([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo actualizar el puesto.");
      void hapticError();
    } finally {
      setTogglingStallId(null);
    }
  }

  function onStallSwitch(stall: StallOut, next: boolean) {
    if (next) {
      void applyStallActive(stall, true);
      return;
    }
    const check = canDeactivateStall({
      stall,
      stalls,
      openSessions,
      employees,
    });
    if (!check.ok) {
      setError(check.reason);
      void hapticError();
      return;
    }
    setDeactivateWarnings(check.warnings);
    setPendingDeactivate(stall);
  }

  async function exit() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      setConfirmSignOutOpen(false);
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  }

  const clabeStatus = (onboarding?.pey.codi_status || "").toUpperCase();
  const clabeActive = clabeStatus === "ACTIVE";
  const clabeValidating =
    clabeStatus === "PENDING" ||
    clabeStatus === "PROCESSING" ||
    profile.business.pey_status === "pending_clabe";
  const peyReadiness = codiReadiness(onboarding, profile.business);
  const peySummary = peyPhaseSummary(peyReadiness.phase, peyReadiness.missing);
  const peyPendingClabe = peyReadiness.phase === "pending_clabe" || clabeValidating;
  const apiKeyConfigured = Boolean(onboarding?.pey.api_key_configured);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: space[16], gap: space[20] }} keyboardShouldPersistTaps="handled">
        <Title>Cuenta</Title>
        <Banner text="MESA no toca tu dinero. CoDi se cobra en tu cuenta Pey." />
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

        {profile.user.role === "owner" ? (
          <>
            <Section title="Negocio">
              <View style={{ flexDirection: "row", gap: space[12], alignItems: "center" }}>
                <Avatar
                  name={profile.business.name}
                  photoUrl={profile.business.photo_url}
                  size={64}
                  recyclingKey={`business-${profile.business.id}`}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[typography.h2]} numberOfLines={1}>
                    {profile.business.name}
                  </Text>
                  <Text style={[typography.caption, { color: color.muted }]} numberOfLines={1}>
                    {profile.business.owner_name}
                  </Text>
                  <Pill
                    label={profile.business.mode === "colaborativo" ? "Colaborativo" : "Solo"}
                    tone={profile.business.mode === "colaborativo" ? "codi" : "neutral"}
                  />
                </View>
              </View>
              <ActionButton
                tone="outline"
                label="Editar perfil"
                onPress={() => setEditProfileOpen(true)}
              />
              <ActionButton
                tone="outline"
                label="Seguridad de la cuenta"
                onPress={() => setSecurityOpen(true)}
              />

              <Text style={typography.caption}>Modo del negocio</Text>
              <View style={{ flexDirection: "row", gap: space[8] }}>
                {(["solo", "colaborativo"] as const).map((item) => (
                  <Pressable
                    key={item}
                    accessibilityRole="button"
                    accessibilityLabel={item === "solo" ? "Modo Solo" : "Modo Colaborativo"}
                    onPress={() => setMode(item)}
                    style={{
                      flex: 1,
                      minHeight: 52,
                      borderRadius: radius.control,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: mode === item ? color.ink : color.surface,
                    }}>
                    <Text
                      style={{
                        fontFamily: fontFamily.semibold,
                        color: mode === item ? color.bg : color.ink,
                      }}>
                      {item === "solo" ? "Solo" : "Colaborativo"}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <ActionButton label="Guardar modo" disabled={savingMode} onPress={saveMode} />
              {employeesLoadFailed ? (
                <View style={{ gap: space[8] }}>
                  <Banner tone="error" text="No se pudieron cargar los empleados." />
                  <ActionButton
                    tone="outline"
                    label="Reintentar"
                    onPress={async () => {
                      setError("");
                      try {
                        const list = await mesa.employees();
                        setEmployees(list);
                        setEmployeesLoadFailed(false);
                      } catch (err) {
                        setEmployeesLoadFailed(true);
                        setError(err instanceof ApiError ? err.message : "No se pudieron cargar los empleados.");
                      }
                    }}
                  />
                </View>
              ) : null}
              {profile.business.mode !== "colaborativo" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Empleados"
                  onPress={() => router.push("/empleados")}
                  style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={[typography.label, { color: color.ink, fontFamily: fontFamily.semibold }]}>
                    Ver empleados
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cargar catálogo demo y limpiar pruebas"
                onPress={() => {
                  setError("");
                  setConfirmSeed(true);
                }}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={[typography.caption, { color: color.muted }]}>
                  {productCount === 0
                    ? "Cargar catálogo demo"
                    : "Recargar demo y limpiar productos de prueba"}
                </Text>
              </Pressable>
            </Section>

            <Section title="Mis puestos">
              {orderedStalls.length === 0 ? (
                <Text style={[typography.body, { color: color.muted }]}>Aún no hay puestos.</Text>
              ) : (
                orderedStalls.map((stall) => (
                  <View
                    key={stall.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: space[12],
                      opacity: stall.is_active ? 1 : 0.55,
                      paddingVertical: space[4],
                    }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[typography.label, { fontFamily: fontFamily.semibold }]} numberOfLines={1}>
                        {stall.name}
                      </Text>
                      <Pill label={stall.is_active ? "Activo" : "Inactivo"} tone={stall.is_active ? "ok" : "neutral"} />
                    </View>
                    <Switch
                      accessibilityLabel={
                        stall.is_active ? `Desactivar ${stall.name}` : `Reactivar ${stall.name}`
                      }
                      value={stall.is_active}
                      disabled={togglingStallId === stall.id}
                      onValueChange={(next) => onStallSwitch(stall, next)}
                      trackColor={{ false: color.line, true: color.okSoft }}
                      thumbColor={stall.is_active ? color.ok : color.muted}
                    />
                  </View>
                ))
              )}
              <ActionButton tone="outline" label="Agregar puesto" onPress={openAddStall} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ver inventario por puesto"
                onPress={() => router.push("/inventario")}
                style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={[typography.caption, { color: color.muted }]}>Ver inventario por puesto</Text>
              </Pressable>
            </Section>

            <Section title="Cobros con Pey">
              {peyLoadError ? (
                <View style={{ gap: space[8] }}>
                  <Banner tone="error" text="No se pudo consultar Pey" />
                  <ActionButton
                    tone="outline"
                    label="Reintentar"
                    onPress={() => {
                      load();
                    }}
                  />
                </View>
              ) : (
                <>
                  <Text style={typography.body}>
                    {peyPendingClabe
                      ? PEY_PENDING_CLABE_BANNER
                      : (onboarding?.state_label ?? "Pey sin configurar")}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                    <Pill
                      label={apiKeyConfigured ? "API key" : "Sin API key"}
                      tone={apiKeyConfigured ? "ok" : "warn"}
                    />
                    <Pill
                      label={
                        clabeActive
                          ? "CLABE"
                          : clabeValidating || peyPendingClabe
                            ? "CLABE en validación"
                            : "Sin CLABE"
                      }
                      tone={clabeActive ? "ok" : "warn"}
                    />
                    <Pill
                      label={onboarding?.pey.webhook_configured ? "Webhook" : "Sin webhook"}
                      tone={onboarding?.pey.webhook_configured ? "ok" : "warn"}
                    />
                  </View>
                  <Text style={[typography.body, { color: peyPendingClabe ? color.warn : color.muted }]}>
                    {peyPendingClabe ? PEY_PENDING_CLABE_BANNER : peySummary}
                  </Text>
                </>
              )}
              <ActionButton
                tone="codi"
                label="Asistente Pey"
                onPress={() => router.push("/pey" as Href)}
              />
            </Section>

            <Section title="Avisos">
              <Text style={[typography.body, { color: color.muted }]}>
                {localTested
                  ? WHATSAPP_TESTED_LABEL
                  : whatsapp?.configured
                    ? `WhatsApp ${whatsapp.whatsapp_number_masked ?? "listo"}`
                    : "WhatsApp sin configurar en este teléfono"}
              </Text>
              <ActionButton
                label="Clara — Asistente WhatsApp"
                onPress={() => router.push("/whatsapp" as Href)}
              />
              <Text style={[typography.caption, { color: color.muted }]}>
                Mensajes con 1 clic y confirmación manual. Envío automático próximamente.
              </Text>
              {notes.length > 0 ? (
                <View style={{ gap: space[8] }}>
                  <Text style={typography.caption}>Buzón</Text>
                  {notes.map((note) => (
                    <View
                      key={note.id}
                      style={{
                        backgroundColor: color.surface,
                        borderRadius: radius.control,
                        padding: space[12],
                        gap: 4,
                      }}>
                      <Text style={[typography.label, { fontFamily: fontFamily.semibold }]}>{note.title}</Text>
                      <Text style={[typography.caption, { color: color.muted }]}>{note.body}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Section>
          </>
        ) : (
          <Section title="Negocio">
            <Banner
              text={`Código ${
                employeeCodeVisible
                  ? profile.employee?.code ?? ""
                  : maskEmployeeCode(profile.employee?.code ?? "")
              }. Tu puesto está en Vender.`}
            />
            {profile.employee?.code ? (
              <ActionButton
                tone="outline"
                label={employeeCodeVisible ? "Ocultar código" : "Mostrar código"}
                onPress={() => setEmployeeCodeVisible((current) => !current)}
              />
            ) : null}
          </Section>
        )}

        <Section title="Sesión">
          <Text style={[typography.caption, { color: color.muted }]}>
            Sales de MESA solo en este dispositivo.
          </Text>
          <ActionButton
            tone="outline"
            label="Cerrar sesión"
            onPress={() => setConfirmSignOutOpen(true)}
          />
        </Section>
      </ScrollView>

      <Sheet
        visible={confirmSignOutOpen}
        onClose={() => {
          if (signingOut) return;
          setConfirmSignOutOpen(false);
        }}
        onEnter={() => void exit()}
        title="Cerrar sesión"
        accessibilityLabel="Confirmar cerrar sesión">
        <Text style={typography.body}>Saldrás de MESA en este dispositivo.</Text>
        <ActionButton
          tone="danger"
          label="Cerrar sesión"
          disabled={signingOut}
          onPress={() => void exit()}
        />
        <ActionButton
          tone="outline"
          label="Cancelar"
          disabled={signingOut}
          onPress={() => setConfirmSignOutOpen(false)}
        />
      </Sheet>

      <Sheet
        visible={Boolean(pendingDeactivate)}
        onClose={() => {
          if (togglingStallId) return;
          setPendingDeactivate(null);
          setDeactivateWarnings([]);
        }}
        title="Desactivar puesto"
        accessibilityLabel="Confirmar desactivar puesto">
        <Text style={typography.body}>
          ¿Desactivar {pendingDeactivate?.name}? Dejará de aparecer en Vender e Inventario.
        </Text>
        {deactivateWarnings.map((warning) => (
          <Banner key={warning} tone="error" text={warning} />
        ))}
        <ActionButton
          tone="danger"
          label="Desactivar"
          disabled={Boolean(togglingStallId)}
          onPress={() => {
            if (pendingDeactivate) void applyStallActive(pendingDeactivate, false);
          }}
        />
        <ActionButton
          tone="outline"
          label="Cancelar"
          disabled={Boolean(togglingStallId)}
          onPress={() => {
            setPendingDeactivate(null);
            setDeactivateWarnings([]);
          }}
        />
      </Sheet>

      <Sheet
        visible={Boolean(modeConfirm)}
        onClose={() => {
          if (savingMode) return;
          setModeConfirm(null);
        }}
        title={modeConfirm?.title ?? "Cambiar modo"}
        accessibilityLabel="Confirmar cambio de modo">
        <Text style={typography.body}>{modeConfirm?.message}</Text>
        {modeConfirm?.warnings.map((warning) => (
          <Banner key={warning} tone="error" text={warning} />
        ))}
        <ActionButton
          label="Confirmar"
          disabled={savingMode}
          onPress={() => void commitMode(mode)}
        />
        <ActionButton
          tone="outline"
          label="Cancelar"
          disabled={savingMode}
          onPress={() => setModeConfirm(null)}
        />
      </Sheet>

      <Sheet
        visible={Boolean(modeBlock)}
        onClose={() => setModeBlock(null)}
        title="No se puede cambiar"
        accessibilityLabel="Bloqueo de cambio de modo">
        <Text style={typography.body}>{modeBlock?.reason}</Text>
        {modeBlock?.goToEmployees ? (
          <ActionButton
            label="Ir a Empleados"
            onPress={() => {
              setModeBlock(null);
              router.push("/empleados");
            }}
          />
        ) : null}
        <ActionButton tone="outline" label="Entendido" onPress={() => setModeBlock(null)} />
      </Sheet>

      <Sheet
        visible={confirmSeed}
        onClose={() => {
          if (seeding) return;
          setConfirmSeed(false);
        }}
        title="Cargar catálogo demo"
        accessibilityLabel="Confirmar catálogo demo">
        <Text style={typography.body}>
          Se dejan 2 productos realistas (Chicharrones $30, Papas $45) con stock suficiente y se
          archivan productos de prueba ($0.01 / “Prueba Auditoría”).
        </Text>
        <ActionButton label="Cargar demo" disabled={seeding} onPress={() => void seed()} />
        <ActionButton
          tone="outline"
          label="Cancelar"
          disabled={seeding}
          onPress={() => setConfirmSeed(false)}
        />
      </Sheet>

      <Sheet
        visible={addStallOpen}
        onClose={() => {
          if (savingStall) return;
          setAddStallOpen(false);
        }}
        title="Agregar puesto"
        accessibilityLabel="Agregar puesto">
        <Field label="Nombre" value={stallName} onChangeText={setStallName} autoFocus />
        <Field
          label="Dirección (opcional)"
          value={stallAddress}
          onChangeText={setStallAddress}
          placeholder="Calle y colonia"
        />
        {stallFormError ? <Banner tone="error" text={stallFormError} /> : null}
        <ActionButton label="Guardar puesto" disabled={savingStall} onPress={() => void saveStall()} />
        <ActionButton
          tone="outline"
          label="Cancelar"
          disabled={savingStall}
          onPress={() => setAddStallOpen(false)}
        />
      </Sheet>

      {profile.user.role === "owner" ? (
        <>
          <EditProfileSheet
            visible={editProfileOpen}
            business={profile.business}
            onClose={() => setEditProfileOpen(false)}
            onSaved={async (updated) => {
              // applyBusiness/refreshProfile guardan caché sin photo_url (storage).
              try {
                await refreshProfile();
              } catch {
                await applyBusiness(updated);
              }
              setNotice("Perfil actualizado");
              void hapticSuccess();
            }}
          />
          <AccountSecuritySheet
            visible={securityOpen}
            currentEmail={profile.user.email}
            onClose={() => setSecurityOpen(false)}
            onSaved={(message) => {
              setNotice(message);
              void hapticSuccess();
              void refreshProfile().catch(() => undefined);
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}
