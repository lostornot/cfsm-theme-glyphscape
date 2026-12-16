import { useEffect, useState } from "react"
import type { Node } from "@/lib/api"

type Route = { family: number; city: string; isp: string; direction: "in" | "out"; route: string[]; reached: boolean; at: string; rtt: number | null; job: string }
type Summary = Record<string, Route[]>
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
  const sorted = [...routes].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const shown = full ? sorted : sorted.slice(0, 3)
  return (
    <div className="mt-2.5 min-w-0 space-y-1.5 text-[11px]" aria-label="Route Lab">
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <a href="https://route.offmap.uk/" target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="hover:underline">Route Lab ↗</a>
        <span title={new Date(sorted[0].at).toLocaleString()}>{routes.length} routes · {new Date(sorted[0].at).toLocaleDateString()}</span>
      </div>
      {shown.map(r => {
        const stale = Date.now() - Date.parse(r.at) > 24 * 3600000
        const label = [cityNames[r.city] || r.city, ispNames[r.isp] || r.isp, "v" + r.family, r.direction === "in" ? "IN" : "OUT"].join(" ")
        const route = r.route.join(" → ")
        const tip = [label, route, new Date(r.at).toLocaleString(), r.reached ? "Target reached" : "Target not confirmed", stale ? "Snapshot older than 24h" : ""].filter(Boolean).join("\n")
        return <div key={[r.family,r.city,r.isp,r.direction].join(":")} title={tip} data-tip={tip} className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-muted-foreground">{label}</span>
          <span className={full ? "min-w-0 break-words ml-auto text-right" : "min-w-0 truncate ml-auto text-right"}>{route}</span>
          <span className="shrink-0 text-muted-foreground tnum">{r.rtt == null ? (r.reached ? "—" : "Partial") : r.rtt.toFixed(0) + "ms"}{stale ? "*" : ""}</span>
        </div>
      })}
      {!full && routes.length > shown.length && <div className="text-muted-foreground text-right">All {routes.length} in details</div>}
    </div>
  )
}
