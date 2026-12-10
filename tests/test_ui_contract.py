import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OPENAPI = ROOT / "contracts" / "mesa-openapi.json"
SRC = ROOT / "apps" / "web" / "src"
OMITIR_ALLOWED = {SRC / "app" / "whatsapp.tsx"}


def test_logic_selftest():
    result = subprocess.run(
        ["node", "--experimental-strip-types", "apps/web/src/logic/selftest.ts"],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "ok" in result.stdout


def test_sale_flow_reducer():
    result = subprocess.run(
        ["node", "--experimental-strip-types", "apps/web/src/features/sell/saleFlowReducer.test.ts"],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "ok" in result.stdout


def test_offline_queue():
    result = subprocess.run(
        ["node", "--experimental-strip-types", "apps/web/src/features/sell/offlineQueue.test.ts"],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "ok" in result.stdout


def test_image_helpers():
    result = subprocess.run(
        ["node", "--experimental-strip-types", "apps/web/src/logic/image.test.ts"],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "ok" in result.stdout


def test_network_policy():
    result = subprocess.run(
        ["node", "--experimental-strip-types", "apps/web/src/api/networkPolicy.test.ts"],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "ok" in result.stdout


def test_no_skip_button_outside_whatsapp_wizard():
    for path in SRC.rglob("*.tsx"):
        if path in OMITIR_ALLOWED:
            continue
        text = path.read_text()
        assert "Omitir" not in text, path


def test_whatsapp_wizard_has_omit():
    text = (SRC / "app" / "whatsapp.tsx").read_text()
    assert "Omitir" in text


def test_client_paths_exist_in_openapi():
    spec = json.loads(OPENAPI.read_text())
    client = (SRC / "api" / "client.ts").read_text()
    found = re.findall(r"/api/v1/[A-Za-z0-9_./${}-]+", client)
    assert found, "el cliente no declara rutas"
    known = set(spec["paths"])
    missing = []
    for raw in found:
        if "${" in raw:
            prefix = raw.split("${", 1)[0].rstrip("/")
            if not any(path.startswith(prefix + "/") or path == prefix for path in known):
                missing.append(raw)
        elif raw.rstrip("/") not in known:
            missing.append(raw)
    assert not missing, missing


def test_visual_rules():
    rules = (SRC / "logic" / "rules.ts").read_text()
    ui = (SRC / "ui" / "ui.tsx").read_text()
    tabs = (SRC / "logic" / "tabs.ts").read_text()
    assert 'guideZeroProducts: "Registrar primer producto"' in rules
    assert 'guideHasProducts: "Hacer primera venta"' in rules
    assert "cobrarHeight: 52" in rules
    assert "codiHeight: 56" in rules
    assert 'codiColor: "#FF6B00"' in rules
    assert "rules.cobrarHeight" in ui
    assert "rules.codiColor" in ui
    assert "rules.codiHeight" in ui
    assert "Supervisar" in tabs
    assert "Mi Turno" in tabs


def test_cursorrules_present():
    text = (ROOT / ".cursor" / "rules" / "mesa-core.mdc").read_text()
    assert "No modifiques el backend" in text
    assert "Colaborativo" in text
    assert (ROOT / "apps" / "web" / "src" / "auth" / "bootDecision.ts").exists()
