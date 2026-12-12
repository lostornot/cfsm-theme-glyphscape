import { memo } from "react"
import { Flag } from "@/components/Flag"
import { cn } from "@/lib/utils"

type Stack = { status?: string; region?: string | null; confirmed?: string | null; confirmedAt?: number | null }
type Snapshot = { at: number; source: string; v4?: Stack; v6?: Stack }
const region = (x: unknown) => typeof x === "string" && /^[A-Z]{2}$/.test(x) ? x : null

export function parseMetaLegal(raw: unknown): Snapshot | null {
  if (typeof raw !== "string") return null
  try {
    const v = JSON.parse(raw)
    return v && v.source === "Meta Legal" && Number.isFinite(v.at) && v.at > 0 && v.v4 && v.v6 ? v : null
  } catch { return null }
}

export const MetaLegalStrip = memo(function MetaLegalStrip({ raw, apiBase }: { raw?: string | null; apiBase?: string }) {
  const data = parseMetaLegal(raw)
  if (!data) return null
  const stale = Date.now() - data.at > 13 * 3600000
  return (
    <div className="mt-2.5 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px]" aria-label="Meta Legal">
      <span className="shrink-0 text-muted-foreground">Meta Legal</span>
      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
      {(["v4", "v6"] as const).map(f => {
        const s = data[f]
        const observed = s?.status === "ok" ? region(s.region) : null
        const confirmed = region(s?.confirmed)
        const value = observed ?? confirmed
        const uncertain = stale || !observed || observed !== confirmed
        const tip = ["Meta Legal · "+f, new Date(data.at).toLocaleString(), "Observed: "+(observed ?? s?.status ?? "unknown"), "Confirmed: "+(confirmed ?? "—"), stale ? "Stale snapshot" : !observed ? "Latest check failed" : observed !== confirmed ? "Awaiting confirmation" : ""].filter(Boolean).join("\n")
        return <span key={f} data-tip={tip} title={tip} className={cn(
          "inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 leading-none tnum whitespace-nowrap",
          uncertain ? "border-dashed border-border opacity-65 text-muted-foreground" : value === "CN"
            ? "border-[color:var(--warn)] text-warn"
            : "border-border text-foreground"
        )}><span className="text-muted-foreground">{f}</span>{value && <span className="pointer-events-none inline-flex"><Flag key={value} code={value} apiBase={apiBase} className="h-2.5 w-[15px] rounded-[1px]" /></span>}<span>{value ?? "—"}{uncertain && value ? "*" : ""}</span></span>
      })}
      </div>
    </div>
  )
})
