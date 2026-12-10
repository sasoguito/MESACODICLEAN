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
