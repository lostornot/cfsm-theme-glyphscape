export type LabRoute = { family: number; city: string; isp: string; direction: "in" | "out"; route: string[]; reached: boolean; at: string; rtt: number | null; job: string; provider?: string; observed?: string | null; observedAt?: string; confirmed?: string | null; confirmedAt?: string | null; lastValidAt?: string | null; status?: string }
const labels: [RegExp, string][] = [
  [/^(CMIN2|AS58807)$/i, "CMIN2"], [/^(CMI|AS58453)$/i, "CMI"],
  [/^(?:\u8054\u901a)?9929$|^AS9929$/i, "9929"],
  [/^CN2$|^AS4809$/i, "CN2"], [/^CTG$|^AS23764$/i, "CTG"],
  [/^AS10099$|^\u8054\u901a\u56fd\u9645$/, "AS10099"],
  [/^(?:\u8054\u901a)?4837$|^AS4837$/i, "4837"], [/^(?:\u7535\u4fe1)?163$|^AS4134$/i, "163"],
]
export function routeAttribute(r: LabRoute): string | undefined {
  const hops = (r.direction === "in" ? [...r.route].reverse() : r.route).map(x => x.split(/\s*\/\s*/).map(t => t.trim()))
  const found = hops.flatMap(h => labels.filter(([p]) => h.some(x => p.test(x))).map(([,v]) => v))
  const strong = found.find(x => ["CMIN2","CMI","9929","CN2","CTG"].includes(x))
  if (strong) return strong
  if (found.includes("AS10099")) return found.includes("4837") ? "4837" : "AS10099"
  return found.find(x => x === "4837" || x === "163")
}
export const isOptimizedRoute = (label: string | undefined) => ["CMIN2", "9929", "CN2", "CTG", "AS10099"].includes(label || "")
export function routeCell(routes: LabRoute[], family: number, isp: string, direction: "in" | "out") {
  const sorted = routes.filter(r => r.family === family && r.isp === isp && r.direction === direction)
    .sort((a,b) => Date.parse(b.at) - Date.parse(a.at))
  const latest = sorted.filter((r,i) => sorted.findIndex(s => s.city === r.city) === i)
  const known = latest.map(r => ({ r, label: r.observed === undefined ? routeAttribute(r) : (r.observed ?? r.confirmed ?? undefined) })).filter(x => x.label !== undefined)
  const primary = known[0]
  const conflict = new Set(known.map(x => x.label)).size > 1
  return { label: primary?.label, conflict, stale: primary ? Date.now() - Date.parse(primary.r.lastValidAt || primary.r.at) > 13 * 3600000 : false,
    partial: primary ? !primary.r.reached : false, observations: latest, selected: primary?.r }
}
