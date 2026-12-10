import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";

import { ApiError, mesa } from "@/api/client";
import type { EmployeeOut, StallOut } from "@/api/types";
import { useSession } from "@/auth/session";
import { pickCompressedSquarePhoto } from "@/logic/image";
import { normalizeMxPhone } from "@/logic/money";
import { waMeUrl } from "@/logic/whatsappPrefs";
import { ActionButton, Avatar, Banner, Card, Field, Muted, Screen, Title, font } from "@/ui/ui";

export default function EmployeesScreen() {
  const { profile } = useSession();
  const [employees, setEmployees] = useState<EmployeeOut[]>([]);
  const [stalls, setStalls] = useState<StallOut[]>([]);
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [phone, setPhone] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [canSellFlag, setCanSellFlag] = useState(true);
  const [canWaste, setCanWaste] = useState(true);
  const [canMerchandise, setCanMerchandise] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    if (!profile || profile.user.role !== "owner") return undefined;
    let alive = true;
    Promise.all([mesa.employees(), mesa.stalls()])
      .then(([people, stallList]) => {
        if (!alive) return;
        setEmployees(people);
        setStalls(stallList.filter((stall) => stall.is_active));
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : "No se pudieron cargar los empleados.");
      });
    return () => {
      alive = false;
    };
  }, [profile]);

  useFocusEffect(load);

  if (!profile) return null;
  if (profile.user.role !== "owner") {
    return (
      <Screen>
        <View style={{ padding: 20, gap: 12 }}>
          <Banner text="Los empleados no administran el equipo." />
          <ActionButton label="Volver a vender" onPress={() => router.replace("/vender")} />
        </View>
      </Screen>
    );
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
      setNotice(
        created.invite_url
          ? `${created.full_name} entra con el código ${created.code} (enlace listo para WhatsApp).`
          : `${created.full_name} entra con el código ${created.code}.`,
      );
      setName("");
      setNickname("");
      setPhone("");
      setPhoto(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo crear al empleado.");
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
      setNotice(`Nuevo código de ${updated.full_name}: ${updated.code}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo regenerar el código.");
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
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Title>Empleados</Title>
        <Banner text="La API aún no expone PATCH de empleados; aquí creas, regeneras código y compartes por WhatsApp." />
        {error ? <Banner tone="error" text={error} /> : null}
        {notice ? <Banner tone="ok" text={notice} /> : null}
        {employees.map((employee) => (
          <Card key={employee.id}>
            <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <Avatar
                name={employee.full_name}
                photoUrl={employee.photo_url}
                size={48}
                recyclingKey={`employee-${employee.id}`}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: font.semibold, fontSize: 16 }}>{employee.full_name}</Text>
                <Muted>{`Código ${employee.code} · ${employee.status}`}</Muted>
              </View>
            </View>
            <ActionButton tone="outline" label="Nuevo código" onPress={() => regenerate(employee.id)} />
            <ActionButton tone="outline" label="Invitar por WhatsApp" onPress={() => shareInvite(employee)} />
          </Card>
        ))}
        <Field label="Nombre" value={name} onChangeText={setName} />
        <Field label="Apodo" value={nickname} onChangeText={setNickname} />
        <Field label="Teléfono" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        <View style={{ alignItems: "center", gap: 8 }}>
          <Avatar name={name || nickname || "E"} photoUrl={photo} recyclingKey="employee-new" />
          <ActionButton tone="outline" label={photo ? "Cambiar foto" : "Agregar foto"} onPress={() => void pickPhoto()} />
        </View>
        <ActionButton
          tone={canSellFlag ? "black" : "outline"}
          label={canSellFlag ? "Puede vender: sí" : "Puede vender: no"}
          onPress={async () => setCanSellFlag((value) => !value)}
        />
        <ActionButton
          tone={canWaste ? "black" : "outline"}
          label={canWaste ? "Merma/gastos: sí" : "Merma/gastos: no"}
          onPress={async () => setCanWaste((value) => !value)}
        />
        <ActionButton
          tone={canMerchandise ? "black" : "outline"}
          label={canMerchandise ? "Entradas: sí" : "Entradas: no"}
          onPress={async () => setCanMerchandise((value) => !value)}
        />
        <ActionButton label="Crear empleado" onPress={create} />
      </ScrollView>
    </Screen>
  );
}
