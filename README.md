# gpu-vram

Hermes Desktop plugin: a status bar chip with **aggregate VRAM across ALL NVIDIA GPUs** on the gateway host. Click the chip for a popover with a per-GPU breakdown.

**Why:** the built-in *System resources* chip reports only GPU 0 — the backend probe (`hermes_cli/local_runtime/hardware.py`) takes the first `nvidia-smi` row. This plugin sums every card.

## What you see

- **Chip:** `GPU 4× · 45G/64G` — card count, used/total VRAM (5 s poll).
- **Popover (click):** header with device name, then one meter row per GPU — label `GPU n · util%`, value `used / total GB`, green bar for VRAM usage — plus a total row. Styled with the same components and CSS classes as the built-in *Systemressourcen* panel, so it follows your theme.

## Backend

`GET /api/plugins/gpu-vram/gpus` (served by the gateway at `/api/plugins/gpu-vram/…`)

- Read-only `nvidia-smi` snapshot: index, name, `memory.total/used/free`, `utilization.gpu` for **every** card.
- 3 s server-side cache with a lock (single spawn per poll window), 15 s command timeout.
- No writes, no secrets, no shell — one `nvidia-smi --query-gpu=… --format=csv` call.

## Install

Requirements: Hermes Agent ≥ 1.0, `nvidia-smi` on the gateway host (NVIDIA driver).

### 1. Gateway host (backend)

Copy this repo to `~/.hermes/plugins/gpu-vram/` (or `hermes plugins install michal-slavik-life/hermes-multigpu-plugin` if your Hermes version installs from GitHub), then add `gpu-vram` to `plugins.enabled` in `config.yaml`:

```yaml
plugins:
  enabled:
    - gpu-vram
```

Notes:

- The enabled set is read per request — no gateway restart needed; the API router mounts on the first request.
- On multi-profile gateways (profile-scoped plugin hosts), also add `gpu-vram` to `plugins.enabled` in the profile's `config.yaml` (`hermes config set plugins.enabled '[…]'`).
- Verify: `hermes plugins list` / hit the endpoint — it returns `{"ok": true, "gpus": [...], "totals": {...}}`.

### 2. Desktop app (UI half)

Copy `desktop/plugin.js` to `~/.hermes/desktop-plugins/gpu-vram/plugin.js` on the machine running Hermes Desktop. The app watches that folder and loads standalone plugins enabled by default.

If it doesn't appear: **⌘K → Reload desktop plugins**. A load failure shows a toast naming the error.

## Repo layout

```
plugin.yaml            plugin manifest (name, version, metadata)
dashboard/
  manifest.json        desktop/dashboard manifest (api: plugin_api.py)
  plugin_api.py        FastAPI router — nvidia-smi snapshot for all GPUs
desktop/
  plugin.js            desktop half — statusbar chip + popover (no JSX, jsx() calls)
```

## Tested on

Hermes Agent v1.0.4, 4× NVIDIA RTX 2000 Ada Generation (16 GB each), gateway on Linux, Hermes Desktop on macOS.

## License

MIT — see [LICENSE](LICENSE).
