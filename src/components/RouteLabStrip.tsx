import { useEffect, useState } from "react"
import type { Node } from "@/lib/api"

import { routeCell, routeAttribute, isOptimizedRoute, type LabRoute } from "@/lib/routeLab"
type Summary = Record<string, LabRoute[]>
const cityNames: Record<string, string> = { bj: "BJ", sh: "SH", gd: "GZ" }
const ispNames: Record<string, string> = { cm: "CM", cu: "CU", ct: "CT" }
let cache: Summary | undefined
let last = 0
let pending: Promise<Summary> | undefined

function load(): Promise<Summary> {
  if (cache && Date.now() - last < 60000) return Promise.resolve(cache)
  if (pending) return pending
  pending = fetch("/api/route-lab/summary", { credentials: "same-origin", cache: "no-store" })
    .then(async r => {
      if (!r.ok || !r.headers.get("content-type")?.includes("application/json")) throw new Error("Route Lab unavailable")
      const v = await r.json()
      if (!v || Array.isArray(v) || typeof v !== "object" || v.error) throw new Error("Invalid route summary")
      cache = v
      last = Date.now()
      return v as Summary
    })
    .finally(() => { pending = undefined })
  return pending
}

export function RouteLabStrip({ node, full = false }: { node: Node; full?: boolean }) {
  const [data, setData] = useState<Summary | undefined>(cache)
  useEffect(() => {
    if (window.location.hostname !== "status.offmap.uk") return
    if (node.apiBase && new URL(node.apiBase, window.location.origin).hostname !== window.location.hostname) return
    let live = true
    const update = () => load().then(v => { if (live) setData(v) }).catch(() => {})
    void update()
    const onFocus = () => { void update() }
    window.addEventListener("focus", onFocus)
    return () => { live = false; window.removeEventListener("focus", onFocus) }
  }, [node.apiBase])
  if (typeof window === "undefined" || window.location.hostname !== "status.offmap.uk") return null
  const routes = data?.[node.name.trim().toLowerCase()]
  if (!Array.isArray(routes) || !routes.length) return null
  const families = ([4, 6] as const).filter(f => (f === 4 ? node.ipv4Ok : node.ipv6Ok) || routes.some(r => r.family === f))
  if (!families.length) return null
  return (
    <div className="mt-2.5 min-w-0 text-[10px] tnum" aria-label="Route Lab">
      <div className="grid items-center gap-y-1" style={{ gridTemplateColumns: `minmax(24px, .55fr) repeat(${families.length}, minmax(0, 2fr))`, columnGap: "12px" }}>
        <span />
        {families.map(f => <div key={f} className="grid grid-cols-2 gap-1 text-center text-muted-foreground whitespace-nowrap"><span>v{f} IN</span><span>v{f} OUT</span></div>)}
        {(["cm", "cu", "ct"] as const).flatMap(isp => [
          <span key={isp} className="font-medium text-muted-foreground">{ispNames[isp]}</span>,
          ...families.map(f => <div key={isp + f} className="grid grid-cols-2 gap-1">
            {(["in", "out"] as const).map(direction => {
              const cell = routeCell(routes, f, isp, direction)
              const tip = cell.observations.map(r => [
                `${cityNames[r.city] || r.city} · ${ispNames[r.isp]} · IPv${r.family} ${r.direction.toUpperCase()}`,
                "Source: " + (r.provider === "ripe-atlas" ? "RIPE Atlas" : r.provider === "findping" || r.direction === "out" ? "FindPing" : "Globalping"),
                "Observed: " + (r.observed === undefined ? routeAttribute(r) || "—" : r.observed ?? r.status ?? "—"),
                "Confirmed: " + (r.confirmed ?? "—"),
                "Observed at: " + new Date(r.observedAt || r.at).toLocaleString(),
                "Confirmed at: " + (r.confirmedAt ? new Date(r.confirmedAt).toLocaleString() : "—"),
                r.route.join(" → "),
                r.status && !["ok", "unclassified"].includes(r.status) ? "Latest measurement unavailable" : r.reached ? "Target reached" : "Target not confirmed"
              ].filter(Boolean).join("\n")).join("\n\n")
              const uncertain = cell.stale || cell.conflict || (cell.selected?.observed === null)
              const warning = cell.conflict ? "Different cities have different route attributes" : ""
              const title = [warning, cell.stale ? "Snapshot older than 13h" : "", cell.selected?.observed === null ? "Latest check unavailable" : cell.selected?.observed !== cell.selected?.confirmed ? "Awaiting confirmation" : "", tip].filter(Boolean).join("\n") || "No route measurement"
              return <span key={direction} title={title} data-tip={title} className="flex min-w-0 justify-center">
                {cell.label ? <span className={`inline-flex min-h-[18px] w-full max-w-[56px] items-center justify-center rounded-[4px] border px-0.5 py-0.5 leading-none whitespace-nowrap ${uncertain ? "border-dashed border-border opacity-65 text-muted-foreground" : isOptimizedRoute(cell.label) ? "border-[color:var(--online)] text-online" : "border-border text-foreground"}`}>{cell.label}{uncertain ? "*" : ""}</span> : <span className="text-muted-foreground leading-[18px]">—</span>}
              </span>
            })}
          </div>)
        ])}
      </div>
      {full && <div className="mt-2 text-right"><a href="https://route.offmap.uk/" target="_blank" rel="noreferrer" className="text-muted-foreground hover:underline" onClick={e => e.stopPropagation()}>Route Lab ↗</a></div>}
    </div>
  )
}
