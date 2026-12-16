export type LabRoute = { family: number; city: string; isp: string; direction: "in" | "out"; route: string[]; reached: boolean; at: string; rtt: number | null; job: string; observed?: string | null; observedAt?: string; confirmed?: string | null; confirmedAt?: string | null; lastValidAt?: string | null; status?: string }
const labels: Record<string, [RegExp, string][]> = {
  cm: [[/^(CMIN2|AS58807)$/i, "CMIN2"], [/^(CMI|AS58453)$/i, "CMI"]],
  cu: [[/^(?:\u8054\u901a)?9929$|^AS9929$/i, "9929"], [/^(?:\u8054\u901a)?4837$|^AS4837$/i, "4837"], [/^AS10099$|^\u8054\u901a\u56fd\u9645$/, "AS10099"]],
  ct: [[/^CN2$|^AS4809$/i, "CN2"], [/^CTG$|^AS23764$/i, "CTG"], [/^(?:\u7535\u4fe1)?163$|^AS4134$/i, "163"]],
}
export function routeAttribute(r: LabRoute): string | undefined {
  const hops = r.route.flatMap(x => x.split(/\s*\/\s*/)).map(x => x.trim())
  // Prefer explicitly observed international backbone over domestic access AS.
  // Do not infer GIA, or an international route from the probe's carrier alone.
  for (const [pattern, label] of labels[r.isp] || []) {
    if (hops.some(x => pattern.test(x))) return label
  }
  return undefined
}
export function routeCell(routes: LabRoute[], family: number, isp: string, direction: "in" | "out") {
  const sorted = routes.filter(r => r.family === family && r.isp === isp && r.direction === direction)
    .sort((a,b) => Date.parse(b.at) - Date.parse(a.at))
  const latest = sorted.filter((r,i) => sorted.findIndex(s => s.city === r.city) === i)
  const known = latest.map(r => ({ r, label: r.observed === undefined ? routeAttribute(r) : (r.observed ?? r.confirmed ?? undefined) })).filter(x => x.label !== undefined)
  const primary = known[0]
  const conflict = new Set(known.map(x => x.label)).size > 1
  return { label: primary?.label, conflict, stale: primary ? Date.now() - Date.parse(primary.r.lastValidAt || primary.r.at) > 86400000 : false,
    partial: primary ? !primary.r.reached : false, observations: latest, selected: primary?.r }
}
