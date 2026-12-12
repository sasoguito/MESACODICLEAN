"""Contrato mínimo: rutas del cliente vs OpenAPI + suite de comportamiento Node."""

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OPENAPI = ROOT / "contracts" / "mesa-openapi.json"
SRC = ROOT / "apps" / "web" / "src"
WEB = ROOT / "apps" / "web"


def test_behavior_node_suite():
    result = subprocess.run(
        ["npm", "test"],
        cwd=WEB,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stdout + "\n" + result.stderr


def test_client_paths_exist_in_openapi():
    """Detecta rutas inventadas en el cliente frente a mesa-openapi.json."""
    spec = json.loads(OPENAPI.read_text())
    client = (SRC / "api" / "client.ts").read_text()
    found = re.findall(r"/api/v1/[A-Za-z0-9_./${}-]+", client)
    assert found, "el cliente no declara rutas"
    known = set(spec["paths"])
    # /healthz vive fuera de /api/v1; se valida aparte si aparece.
    if "/healthz" in client:
        assert "/healthz" in known or any(path == "/healthz" for path in known)
    missing = []
    for raw in found:
        if "${" in raw:
            prefix = raw.split("${", 1)[0].rstrip("/")
            if not any(path.startswith(prefix + "/") or path == prefix for path in known):
                missing.append(raw)
        elif raw.rstrip("/") not in known:
            missing.append(raw)
    assert not missing, missing


def test_clara_whatsapp_manual_copy_and_local_preferences():
    clara = (SRC / "app" / "whatsapp.tsx").read_text()
    prefs = (SRC / "logic" / "whatsappPrefs.ts").read_text()
    account = (SRC / "app" / "(app)" / "cuenta.tsx").read_text()

    assert "<Title>Clara — Asistente WhatsApp</Title>" in clara
    assert "Mensajes con 1 clic y confirmación manual." in clara
    assert "Preferencias guardadas en este dispositivo" in clara
    assert "hoy no se envía nada automáticamente" in clara
    assert "El envío automático estará disponible próximamente." in clara
    assert "tú confirmas y envías el mensaje manualmente" in clara
    assert "Próximamente:" in clara
    assert "tú confirmas y envías manualmente" in prefs
    assert "hasWhatsAppPrefs()" in clara
    assert "loadWhatsAppPrefs()" in clara
    assert "phone: phoneEdited.current ? current.phone : local.phone" in clara
    assert "value={prefs.phone}" in clara
    assert "label=\"Clara — Asistente WhatsApp\"" in account
    assert "Mensajes con 1 clic y confirmación manual." in account
    assert "https://wa.me/${e164}?text=${encodeURIComponent(text)}" in prefs


def test_clara_skip_saves_then_offers_an_exit():
    clara = (SRC / "app" / "whatsapp.tsx").read_text()

    skip = clara.split("async function skip()", 1)[1].split("\n  }", 1)[0]
    assert "await saveWhatsAppPrefs(prefs);" in skip
    assert "setPrefsSaved(true);" in skip
    assert "setSkipSaved(true);" in skip
    assert "skipSaved ? (" in clara
    assert '<ActionButton label="Listo" onPress={() => router.replace("/cuenta")} />' in clara


def test_employee_invite_and_required_fields():
    employees = (SRC / "app" / "(app)" / "empleados.tsx").read_text()
    employee_code = (SRC / "logic" / "employeeCode.ts").read_text()

    assert "employeeInviteMessage(employee.nickname || employee.full_name, employee.code)" in employees
    assert "waMeUrl(digits, message)" in employees
    assert 'employee.phone.replace(/\\D/g, "").slice(-10)' in employees
    assert "Hola ${name}, tu código MESA es ${code}." in employee_code
    assert "https://mesacodiclean-web.vercel.app" in employee_code
    assert "«Soy empleado»" in employee_code
    assert 'label="Apodo*"' in employees
    assert 'label="Teléfono*"' in employees
    assert "setEditPhone(employee.phone)" in employees
    assert "if (!normalized) return setError(\"El teléfono debe tener 10 dígitos.\");" in employees
    assert "if (!normalizeMxPhone(draft.phone)) return setError(\"El teléfono debe tener 10 dígitos.\");" in (
        (SRC / "app" / "registro.tsx").read_text()
    )


def test_registration_required_labels_and_visible_password_rule():
    register = (SRC / "app" / "registro.tsx").read_text()

    for label in (
        'label="Nombre*"',
        'label="Correo*"',
        'label="Contraseña*"',
        'label="Confirmar contraseña*"',
        'label="Teléfono*"',
        'label="Nombre del negocio*"',
        'label="Nombre del puesto*"',
    ):
        assert label in register
    assert "Mínimo ${MIN_PASSWORD_LENGTH} caracteres; las contraseñas deben coincidir." in register
    assert "validateNewPassword(draft.password, draft.confirmPassword)" in register
