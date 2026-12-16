"""gpu-vram backend: per-GPU VRAM/utilization snapshot across ALL NVIDIA GPUs.

The built-in 'System resources' statusbar chip reports only GPU 0
(hermes_cli/local_runtime/hardware.py::_cached_nvidia_gpu_query takes the
first nvidia-smi row). This plugin exposes every card so the desktop plugin
can show the aggregate. Read-only: one nvidia-smi spawn per poll, cached
briefly; no state is changed.
"""

from __future__ import annotations

import csv
import logging
import shutil
import subprocess
import threading
import time
from pathlib import Path

from fastapi import APIRouter

log = logging.getLogger("hermes.plugins.gpu-vram")

router = APIRouter()

_QUERY_FIELDS = "index,name,memory.total,memory.used,memory.free,utilization.gpu"
_TTL_S = 3.0  # shorter than the desktop's 5s poll: one spawn per poll at most

_lock = threading.Lock()
_cache: tuple[float, dict | None] = (0.0, None)


def _nvidia_smi_path() -> str | None:
    """nvidia-smi location: PATH first (stripped-PATH sessions), then driver defaults."""
    found = shutil.which("nvidia-smi")
    if found:
        return found
    for cand in ("/usr/bin/nvidia-smi", "/usr/lib/wsl/lib/nvidia-smi"):
        if Path(cand).exists():
            return cand
    return None


def _snapshot() -> dict | None:
    """All GPUs as dicts, or None when nvidia-smi is absent/fails. Cached for _TTL_S."""
    global _cache
    with _lock:
        now = time.monotonic()
        if _cache[1] is not None and now - _cache[0] < _TTL_S:
            return _cache[1]

        exe = _nvidia_smi_path()
        if exe is None:
            _cache = (now, None)
            return None

        try:
            out = subprocess.run(
                [exe, f"--query-gpu={_QUERY_FIELDS}", "--format=csv,noheader,nounits"],
                capture_output=True, text=True, encoding="utf-8", errors="replace",
                timeout=10, check=False,
            )
            if out.returncode != 0 or not out.stdout.strip():
                log.warning("nvidia-smi failed rc=%s: %s", out.returncode, (out.stderr or "").strip()[:200])
                _cache = (now, None)
                return None

            gpus = []
            for row in csv.reader(out.stdout.strip().splitlines(), skipinitialspace=True):
                if len(row) < 6:
                    continue
                idx, name, total, used, free, util = (cell.strip() for cell in row[:6])
                try:
                    gpus.append({
                        "index": int(idx),
                        "name": name,
                        "total_bytes": int(total) << 20,
                        "used_bytes": int(used) << 20,
                        "free_bytes": int(free) << 20,
                        "util_percent": None if util == "N/A" else int(util),
                    })
                except ValueError:
                    continue  # a single malformed row must not lose the rest

            if not gpus:
                _cache = (now, None)
                return None

            data = {
                "gpus": gpus,
                "totals": {
                    "count": len(gpus),
                    "total_bytes": sum(g["total_bytes"] for g in gpus),
                    "used_bytes": sum(g["used_bytes"] for g in gpus),
                },
                "taken_at": time.time(),
            }
            _cache = (now, data)
            return data
        except (OSError, subprocess.TimeoutExpired) as exc:
            log.warning("nvidia-smi probe failed: %s", exc)
            _cache = (now, None)
            return None


@router.get("/gpus")
def get_gpus() -> dict:
    """Every NVIDIA GPU on the host: VRAM total/used/free and utilization."""
    data = _snapshot()
    if data is None:
        return {"gpus": [], "totals": None, "error": "nvidia-smi unavailable"}
    return data
