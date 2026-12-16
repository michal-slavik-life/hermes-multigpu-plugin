// Hermes desktop plugin: gpu-vram v0.2.1
// Statusbar chip + click popover with aggregate VRAM across ALL NVIDIA GPUs.
// The built-in 'System resources' chip reports only GPU 0
// (hermes_cli/local_runtime/hardware.py takes the first nvidia-smi row);
// this sums every card on the gateway host.
// v0.2.1: chip also shows the AVERAGE utilization across all GPUs (the
// built-in chip's "GPU 45%" load readout, averaged over every card), and
// the popover gets a "Ø Auslastung" meter row for the same average.
// Popover layout follows the built-in Systemressourcen panel:
// header (title + device name) and meter rows (label left, value right,
// green bar below) - one row per GPU plus a total row.
// Backend: GET /api/plugins/gpu-vram/gpus (dashboard/plugin_api.py -
// read-only nvidia-smi snapshot, all cards).
import { host, useQuery, Popover, PopoverTrigger, PopoverContent } from '@hermes/plugin-sdk'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'gpu-vram'
const POLL_MS = 5000
const GIB = 1 << 30

function fmt0(bytes) {
  return bytes == null ? '\u2014' : Math.round(bytes / GIB) + 'G'
}

function fmt1(bytes) {
  return bytes == null ? '\u2014' : (bytes / GIB).toFixed(1) + ' GB'
}

function pct(used, total) {
  return used != null && total ? Math.round((used / total) * 100) : null
}

// Average GPU utilization across all cards (built-in chip shows GPU 0 only).
function avgUtil(gpus) {
  const vals = gpus.map((g) => g.util_percent).filter((v) => v != null)
  if (!vals.length) return null
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
}

// Same markup/classes as the built-in MeterRow
// (apps/desktop/src/app/shell/system-resources-statusbar.tsx).
function meterRow(label, percent, value) {
  return jsxs('div', {
    className: 'grid gap-1',
    children: [
      jsxs('div', {
        className: 'flex items-baseline justify-between gap-2',
        children: [
          jsx('span', { className: 'truncate text-muted-foreground', children: label }),
          jsx('span', {
            className: 'shrink-0 whitespace-nowrap tabular-nums text-foreground',
            children: value,
          }),
        ],
      }),
      percent !== null
        ? jsx('div', {
            className: 'h-1.5 w-full overflow-hidden rounded-full bg-(--ui-bg-tertiary)',
            children: jsx('div', {
              className: 'h-full rounded-full bg-primary transition-[width] duration-500',
              style: { width: `${Math.max(1, Math.min(100, percent))}%` },
            }),
          })
        : null,
    ],
  })
}

export default {
  id: ID,
  name: 'GPU VRAM',
  register(ctx) {
    ctx.register({
      id: 'chip',
      area: 'statusBar.right',
      order: 125,
      render: () => {
        const { data } = useQuery({
          queryKey: [ID, 'gpus'],
          queryFn: () => ctx.rest('/gpus'),
          refetchInterval: POLL_MS,
          retry: false,
        })

        const gpus = data && Array.isArray(data.gpus) ? data.gpus : []
        const totals = data && data.totals
        const ready = Boolean(totals && totals.count)
        const avg = ready ? avgUtil(gpus) : null

        // Compact bar label: "GPU 4x - 41% - 45G/64G": card count, the
        // average utilization (the built-in chip's load readout, averaged
        // over every card) and the aggregate VRAM usage.
        const label = ready
          ? 'GPU ' +
            totals.count +
            '\u00D7 \u00B7 ' +
            (avg != null ? avg + '% \u00B7 ' : '') +
            fmt0(totals.used_bytes) +
            '/' +
            fmt0(totals.total_bytes)
          : 'GPU \u2014'

        const subtitle = ready
          ? totals.count + '\u00D7 ' + ((gpus[0] && gpus[0].name) || 'GPU')
          : '\u2014'

        // Average load row first (mirrors the built-in GPU-Auslastung row),
        // then one row per GPU, then the VRAM total.
        const rows = [
          ...(avg != null ? [meterRow('\u00D8 Auslastung', avg, avg + ' %')] : []),
          ...gpus.map((g) =>
            meterRow(
              'GPU ' + g.index + (g.util_percent != null ? ' \u00B7 ' + g.util_percent + '%' : ''),
              pct(g.used_bytes, g.total_bytes),
              fmt1(g.used_bytes) + ' / ' + fmt1(g.total_bytes)
            )
          ),
        ]

        const panel = ready
          ? jsxs('div', {
              className: 'grid gap-3 text-[0.75rem]',
              children: [
                jsxs('div', {
                  className: 'flex min-w-0 items-baseline justify-between gap-2',
                  children: [
                    jsx('p', {
                      className: 'shrink-0 font-medium text-foreground',
                      children: 'GPU VRAM',
                    }),
                    jsx('span', {
                      className: 'min-w-0 truncate text-[0.6875rem] text-muted-foreground',
                      children: subtitle,
                    }),
                  ],
                }),
                ...rows,
                meterRow(
                  'Gesamt',
                  pct(totals.used_bytes, totals.total_bytes),
                  fmt1(totals.used_bytes) + ' / ' + fmt1(totals.total_bytes)
                ),
              ],
            })
          : jsx('div', {
              className: 'p-1 text-[0.75rem] text-muted-foreground',
              children: 'Keine GPU-Daten vom Gateway \u2014 ist das gpu-vram-Plugin auf dem Backend aktiviert?',
            })

        return jsx(Popover, {
          children: [
            jsx(PopoverTrigger, {
              asChild: true,
              children: jsx('span', {
                className:
                  'cursor-pointer px-1.5 text-[0.6875rem] text-(--ui-text-tertiary) hover:text-(--ui-text-primary)',
                title: 'GPU VRAM',
                children: label,
              }),
            }),
            jsx(PopoverContent, {
              side: 'top',
              align: 'end',
              sideOffset: 8,
              className: 'p-3',
              children: panel,
            }),
          ],
        })
      },
    })
  },
}
