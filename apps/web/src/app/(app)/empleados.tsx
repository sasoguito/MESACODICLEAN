import Ionicons from "@expo/vector-icons/Ionicons";
import * as Clipboard from "expo-clipboard";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Switch, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { EmployeeOut, StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import {
  deactivateConfirmMessage,
  permissionsFromEmployee,
  permissionsPatch,
  type EmployeePermissionsDraft,
} from "@/logic/employeeAdmin";
import { hapticError, hapticSuccess } from "@/logic/haptics";
import { pickCompressedSquarePhoto } from "@/logic/image";
import { maskEmployeeCode } from "@/logic/maskSecret";
import { normalizeMxPhone } from "@/logic/money";
import { waMeUrl } from "@/logic/whatsappPrefs";
import { EmptyState } from "@/ui/EmptyState";
import { ErrorState } from "@/ui/ErrorState";
import { Pill } from "@/ui/Pill";
import { Sheet } from "@/ui/Sheet";
import { SkeletonList } from "@/ui/SkeletonList";
import { Toast } from "@/ui/Toast";
import { ActionButton, Avatar, Banner, Card, Field, Screen, Title } from "@/ui/ui";
import { color, fontFamily, radius, space, type as typography } from "@/ui/theme";

function PermissionSwitch({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        minHeight: 52,
        paddingVertical: space[8],
        borderBottomWidth: 1,
        borderBottomColor: color.line,
      }}>
      <Text style={typography.body}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: color.line, true: color.okSoft }}
        thumbColor={value ? color.ok : color.muted}
      />
    </View>
  );
}

export default function EmployeesScreen() {
  const { profile } = useSession();
  const [employees, setEmployees] = useState<EmployeeOut[]>([]);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [phone, setPhone] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [canSellFlag, setCanSellFlag] = useState(true);
  const [canWaste, setCanWaste] = useState(true);
  const [canMerchandise, setCanMerchandise] = useState(false);
  const [editing, setEditing] = useState<EmployeeOut | null>(null);
  const [editPerms, setEditPerms] = useState<EmployeePermissionsDraft | null>(null);
  const [editTrusted, setEditTrusted] = useState(false);
  const [editName, setEditName] = useState("");
  const [editNickname, setEditNickname] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPhoto, setEditPhoto] = useState<string | null>(null);
  const [editCodeVisible, setEditCodeVisible] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);
  const [confirmBaja, setConfirmBaja] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [revealedCodes, setRevealedCodes] = useState<Set<string>>(() => new Set());

  const fetchLists = useCallback(async () => {
    const [people, stallList] = await Promise.all([mesa.employees(), mesa.stalls()]);
    setEmployees(people);
    setStalls(stallList.filter((stall) => stall.is_active));
  }, []);

  const load = useCallback(() => {
    if (!profile || profile.user.role !== "owner") {
      setLoading(false);
      return undefined;
    }
    let alive = true;
    setError("");
    void fetchLists()
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof ApiError ? err.message : "No se pudieron cargar los empleados.");
        void hapticError();
      })
      .finally(() => {
        if (!alive) return;
        setLoading(false);
        setRefreshing(false);
      });
    return () => {
      alive = false;
    };
  }, [profile, fetchLists]);

  useFocusEffect(load);

  async function onRefresh() {
    setRefreshing(true);
    setError("");
    try {
      await fetchLists();
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : "No se pudieron cargar los empleados.");
      void hapticError();
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }

  if (!profile) return null;
  if (profile.user.role !== "owner") {
    return (
      <Screen>
        <View style={{ padding: space[20], gap: space[12] }}>
          <Banner text="Los empleados no administran el equipo." />
          <ActionButton label="Volver a vender" onPress={() => router.replace("/vender")} />
        </View>
      </Screen>
    );
  }

  function resetForm() {
    setName("");
    setNickname("");
    setPhone("");
    setPhoto(null);
    setCanSellFlag(true);
    setCanWaste(true);
    setCanMerchandise(false);
  }

  function openSheet() {
    resetForm();
    setError("");
    setSheetOpen(true);
  }

  function closeSheet() {
    setSheetOpen(false);
    resetForm();
  }

  function openEditSheet(employee: EmployeeOut) {
    setError("");
    setConfirmBaja(false);
    setEditing(employee);
    const perms = permissionsFromEmployee(employee);
    setEditPerms(perms);
    setEditTrusted(employee.is_trusted);
    setEditName(employee.full_name);
    setEditNickname(employee.nickname);
    setEditPhone(employee.phone);
    setEditPhoto(employee.photo_url);
    setEditCodeVisible(false);
  }

  function closeEditSheet() {
    setEditing(null);
    setEditPerms(null);
    setConfirmBaja(false);
    setSavingPerms(false);
    setDeactivating(false);
    setEditCodeVisible(false);
  }

  async function saveEmployeeEdits() {
    if (!editing || !editPerms || savingPerms) return;
    const normalized = normalizeMxPhone(editPhone);
    if (editName.trim().length < 2 || editNickname.trim().length < 2) {
      return setError("Nombre y apodo necesitan 2 letras.");
    }
    if (!normalized) return setError("El teléfono debe tener 10 dígitos.");

    const profilePatch: Record<string, unknown> = {};
    if (editName.trim() !== editing.full_name) profilePatch.full_name = editName.trim();
    if (editNickname.trim() !== editing.nickname) profilePatch.nickname = editNickname.trim();
    if (normalized !== editing.phone) profilePatch.phone = normalized;
    if ((editPhoto || null) !== (editing.photo_url || null)) {
      profilePatch.photo_url = editPhoto;
    }
    const perms = permissionsPatch(permissionsFromEmployee(editing), {
      ...editPerms,
      is_trusted: editTrusted,
    });
    const patch = { ...profilePatch, ...(perms ?? {}) };
    if (Object.keys(patch).length === 0) {
      setNotice("Sin cambios.");
      return;
    }
    setSavingPerms(true);
    setError("");
    try {
      await mesa.updateEmployee(editing.id, patch);
      await fetchLists();
      setNotice(`${editNickname.trim()} actualizado.`);
      void hapticSuccess();
      closeEditSheet();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar el empleado.");
      void hapticError();
    } finally {
      setSavingPerms(false);
    }
  }

  async function pickEditPhoto() {
    const result = await pickCompressedSquarePhoto();
    if (!result.ok) {
      if (result.reason === "cancel") return;
      return setError(result.message);
    }
    setError("");
    setEditPhoto(result.dataUrl);
  }

  async function deactivateEmployee() {
    if (!editing || deactivating) return;
    if (!confirmBaja) {
      setConfirmBaja(true);
      return;
    }
    setDeactivating(true);
    setError("");
    try {
      await mesa.deactivateEmployee(editing.id);
      await fetchLists();
      setNotice(`${editing.nickname} ya no tiene acceso.`);
      void hapticSuccess();
      closeEditSheet();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo dar de baja.");
      void hapticError();
    } finally {
      setDeactivating(false);
    }
  }

  async function pickPhoto() {
    const result = await pickCompressedSquarePhoto();
    if (!result.ok) {
      if (result.reason === "cancel") return;
      return setError(result.message);
    }
    setError("");
    setPhoto(result.dataUrl);
  }

  async function create() {
    const normalized = normalizeMxPhone(phone);
    if (name.trim().length < 2 || nickname.trim().length < 2) return setError("Nombre y apodo necesitan 2 letras.");
    if (!normalized) return setError("El teléfono debe tener 10 dígitos.");
    setError("");
    try {
      const created = await mesa.createEmployee({
        full_name: name.trim(),
        nickname: nickname.trim(),
        phone: normalized,
        photo_url: photo,
        default_stall_id: stalls[0]?.id ?? null,
        can_sell: canSellFlag,
        can_log_waste_expense: canWaste,
        can_log_merchandise: canMerchandise,
      });
      const people = await mesa.employees();
      setEmployees(
        people.map((person) =>
          person.id === created.id ? { ...person, invite_url: created.invite_url ?? person.invite_url } : person,
        ),
      );
      setNotice(`${created.nickname} entra con el código ${created.code}.`);
      void hapticSuccess();
      closeSheet();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear al empleado.");
      void hapticError();
    }
  }

  async function regenerate(id: string) {
    setError("");
    try {
      const updated = await mesa.regenerateCode(id);
      const people = await mesa.employees();
      setEmployees(
        people.map((person) =>
          person.id === updated.id
            ? { ...person, invite_url: updated.invite_url ?? person.invite_url, code: updated.code }
            : person,
        ),
      );
      setNotice(`Nuevo código de ${updated.nickname}: ${updated.code}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo regenerar el código.");
    }
  }

  async function copyCode(employee: EmployeeOut) {
    try {
      await Clipboard.setStringAsync(employee.code);
      setNotice(`Código de ${employee.nickname} copiado.`);
    } catch {
      setError("No se pudo copiar el código.");
    }
  }

  async function shareInvite(employee: EmployeeOut) {
    const digits = employee.phone.replace(/\D/g, "").slice(-10);
    const lines = [
      `Hola ${employee.nickname}, tu código MESA es ${employee.code}.`,
      employee.invite_url ? `Enlace de invitación: ${employee.invite_url}` : null,
      "Entras directo a Vender.",
    ].filter(Boolean);
    await Linking.openURL(waMeUrl(digits, lines.join("\n")));
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ padding: space[16], gap: space[12] }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[12] }}>
          <Title>Empleados</Title>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Agregar empleado"
            onPress={openSheet}
            style={{
              minHeight: 44,
              paddingHorizontal: space[12],
              borderRadius: radius.control,
              backgroundColor: color.ink,
              alignItems: "center",
              justifyContent: "center",
            }}>
            <Text style={[typography.label, { color: color.bg, fontFamily: fontFamily.semibold }]}>Agregar</Text>
          </Pressable>
        </View>

        {error && !sheetOpen && !editing && !loading ? (
          <ErrorState message={error} onRetry={() => void onRefresh()} />
        ) : null}
        {notice ? <Toast message={notice} onDismiss={() => setNotice("")} /> : null}

        {loading ? <SkeletonList count={4} accessibilityLabel="Cargando empleados" /> : null}

        {!loading && employees.length === 0 ? (
          <EmptyState
            title="Sin empleados"
            message="Agrega a quien vende contigo y comparte su código por WhatsApp."
            actionLabel="Agregar empleado"
            onAction={openSheet}
          />
        ) : null}

        {!loading && employees.length > 0
          ? employees.map((employee) => (
            <Card key={employee.id}>
              <View style={{ flexDirection: "row", gap: space[12], alignItems: "center" }}>
                <Avatar
                  name={employee.nickname || employee.full_name}
                  photoUrl={employee.photo_url}
                  size={56}
                  recyclingKey={`employee-${employee.id}`}
                />
                <View style={{ flex: 1, gap: space[4] }}>
                  <Text style={[typography.h2]} numberOfLines={1}>
                    {employee.nickname}
                  </Text>
                  <Text style={[typography.caption, { color: color.muted }]} numberOfLines={1}>
                    {employee.full_name}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                    {employee.can_sell ? <Pill label="Vende" tone="ok" /> : null}
                    {employee.can_log_waste_expense ? <Pill label="Merma" tone="warn" /> : null}
                    {employee.can_log_merchandise ? <Pill label="Entradas" tone="neutral" /> : null}
                    {!employee.can_sell &&
                    !employee.can_log_waste_expense &&
                    !employee.can_log_merchandise ? (
                      <Pill label="Sin permisos" tone="neutral" />
                    ) : null}
                  </View>
                </View>
              </View>

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space[8],
                  padding: space[12],
                  borderRadius: radius.control,
                  backgroundColor: color.surface,
                }}>
                <Text
                  style={[typography.label, { flex: 1, fontFamily: fontFamily.semibold }]}
                  numberOfLines={1}
                  selectable={revealedCodes.has(employee.id)}>
                  {revealedCodes.has(employee.id)
                    ? employee.code
                    : maskEmployeeCode(employee.code)}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    revealedCodes.has(employee.id)
                      ? `Ocultar código de ${employee.nickname}`
                      : `Mostrar código de ${employee.nickname}`
                  }
                  onPress={() => {
                    setRevealedCodes((current) => {
                      const next = new Set(current);
                      if (next.has(employee.id)) next.delete(employee.id);
                      else next.add(employee.id);
                      return next;
                    });
                  }}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: space[12],
                    borderRadius: radius.control,
                    borderWidth: 1,
                    borderColor: color.line,
                    backgroundColor: color.bg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                  <Text style={[typography.caption, { color: color.ink }]}>
                    {revealedCodes.has(employee.id) ? "Ocultar" : "Mostrar"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Copiar código de ${employee.nickname}`}
                  onPress={() => void copyCode(employee)}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: space[12],
                    borderRadius: radius.control,
                    borderWidth: 1,
                    borderColor: color.line,
                    backgroundColor: color.bg,
                    alignItems: "center",
                    justifyContent: "center",
                    flexDirection: "row",
                    gap: space[4],
                  }}>
                  <Ionicons name="copy-outline" size={16} color={color.ink} />
                  <Text style={[typography.caption, { color: color.ink }]}>Copiar</Text>
                </Pressable>
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space[8] }}>
                <ActionButton
                  tone="outline"
                  label="Compartir por WhatsApp"
                  onPress={() => void shareInvite(employee)}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Editar permisos o dar de baja a ${employee.nickname}`}
                  onPress={() => openEditSheet(employee)}
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    paddingHorizontal: space[12],
                    borderRadius: radius.control,
                    borderWidth: 1,
                    borderColor: color.line,
                    backgroundColor: color.bg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                  <Text style={[typography.caption, { color: color.ink, fontFamily: fontFamily.semibold }]}>
                    Editar / Baja
                  </Text>
                </Pressable>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Nuevo código para ${employee.nickname}`}
                onPress={() => void regenerate(employee.id)}
                style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <Text style={[typography.caption, { color: color.muted }]}>Nuevo código</Text>
              </Pressable>
            </Card>
          ))
          : null}
      </ScrollView>

      <Sheet
        visible={sheetOpen}
        onClose={closeSheet}
        title="Nuevo empleado"
        accessibilityLabel="Alta de empleado">
        {error && sheetOpen ? <Banner tone="error" text={error} /> : null}
        <View style={{ alignItems: "center", gap: space[8] }}>
          <Avatar name={nickname || name || "E"} photoUrl={photo} size={88} recyclingKey="employee-new" />
          <ActionButton
            tone="outline"
            label={photo ? "Cambiar foto" : "Agregar foto"}
            onPress={() => void pickPhoto()}
          />
        </View>
        <Field label="Nombre" value={name} onChangeText={setName} />
        <Field label="Apodo" value={nickname} onChangeText={setNickname} />
        <Field label="Teléfono" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        <Text style={[typography.label, { marginTop: space[4] }]}>Permisos</Text>
        <PermissionSwitch label="Vende" value={canSellFlag} onValueChange={setCanSellFlag} />
        <PermissionSwitch label="Merma" value={canWaste} onValueChange={setCanWaste} />
        <PermissionSwitch label="Entradas" value={canMerchandise} onValueChange={setCanMerchandise} />
        <ActionButton label="Crear empleado" onPress={create} />
      </Sheet>

      <Sheet
        visible={Boolean(editing && editPerms)}
        onClose={closeEditSheet}
        title={editing ? `Editar · ${editing.nickname}` : "Editar empleado"}
        accessibilityLabel="Editar empleado o dar de baja"
        onEnter={() => void saveEmployeeEdits()}>
        {error && editing ? <Banner tone="error" text={error} /> : null}
        {editing ? (
          <View style={{ gap: space[8] }}>
            <Text style={[typography.caption, { color: color.muted }]}>Código</Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: space[8],
                padding: space[12],
                borderRadius: radius.control,
                backgroundColor: color.surface,
              }}>
              <Text
                style={[typography.label, { flex: 1, fontFamily: fontFamily.semibold }]}
                selectable={editCodeVisible}>
                {editCodeVisible ? editing.code : maskEmployeeCode(editing.code)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={editCodeVisible ? "Ocultar código" : "Mostrar código"}
                onPress={() => setEditCodeVisible((current) => !current)}
                style={{
                  minHeight: 44,
                  paddingHorizontal: space[12],
                  borderRadius: radius.control,
                  borderWidth: 1,
                  borderColor: color.line,
                  backgroundColor: color.bg,
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                <Text style={[typography.caption, { color: color.ink }]}>
                  {editCodeVisible ? "Ocultar" : "Mostrar"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copiar código"
                onPress={() => void copyCode(editing)}
                style={{
                  minHeight: 44,
                  paddingHorizontal: space[12],
                  borderRadius: radius.control,
                  borderWidth: 1,
                  borderColor: color.line,
                  backgroundColor: color.bg,
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "row",
                  gap: space[4],
                }}>
                <Ionicons name="copy-outline" size={16} color={color.ink} />
                <Text style={[typography.caption, { color: color.ink }]}>Copiar</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        <Field label="Nombre" value={editName} onChangeText={setEditName} />
        <Field label="Apodo" value={editNickname} onChangeText={setEditNickname} />
        <Field
          label="Teléfono"
          keyboardType="phone-pad"
          value={editPhone}
          onChangeText={setEditPhone}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[12] }}>
          <Avatar photoUrl={editPhoto} name={editNickname || editName || "?"} size={56} />
          <ActionButton tone="outline" label="Cambiar foto" onPress={() => void pickEditPhoto()} />
        </View>
        <Text style={[typography.label, { marginTop: space[4] }]}>Permisos</Text>
        {editPerms ? (
          <>
            <PermissionSwitch
              label="Vende"
              value={editPerms.can_sell}
              onValueChange={(value) => setEditPerms({ ...editPerms, can_sell: value })}
            />
            <PermissionSwitch
              label="Entradas"
              value={editPerms.can_log_merchandise}
              onValueChange={(value) => setEditPerms({ ...editPerms, can_log_merchandise: value })}
            />
            <PermissionSwitch
              label="Merma y gastos"
              value={editPerms.can_log_waste_expense}
              onValueChange={(value) => setEditPerms({ ...editPerms, can_log_waste_expense: value })}
            />
            <PermissionSwitch label="De confianza" value={editTrusted} onValueChange={setEditTrusted} />
          </>
        ) : null}
        <ActionButton
          label={savingPerms ? "Guardando…" : "Guardar cambios"}
          onPress={() => void saveEmployeeEdits()}
        />
        <View
          style={{
            marginTop: space[16],
            paddingTop: space[12],
            borderTopWidth: 1,
            borderTopColor: color.line,
            gap: space[8],
          }}>
          <Text style={[typography.label, { color: color.danger }]}>Zona de peligro</Text>
          {confirmBaja && editing ? (
            <Banner tone="error" text={deactivateConfirmMessage(editing.nickname || editing.full_name)} />
          ) : null}
          <ActionButton
            tone="danger"
            label={
              deactivating
                ? "Dando de baja…"
                : confirmBaja
                  ? "Confirmar baja"
                  : "Dar de baja empleado"
            }
            onPress={() => void deactivateEmployee()}
          />
          {confirmBaja ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancelar baja"
              onPress={() => setConfirmBaja(false)}
              style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={[typography.caption, { color: color.muted }]}>Cancelar</Text>
            </Pressable>
          ) : null}
        </View>
      </Sheet>
    </Screen>
  );
}
