import { useEffect, useState } from "react"
import { ChevronDown, ChartColumn, RefreshCw } from "lucide-react"
import type { Node } from "@/lib/api"
import { httpRequest } from "@/lib/cfsmHttp"
import { bytes, nextTrafficReset, pair } from "@/lib/format"
import { t } from "@/lib/i18n"
import { monthUsage, showsTraffic } from "./NodeCard"
import { cn } from "@/lib/utils"

type Point = { down: number; up: number; partial: boolean }
type Daily = { dates: string[]; values: Record<string, (Point | null)[]>; asOf: number }
const total = (p: Point | null | undefined) => p ? p.down + p.up : -1

export function TrafficStats({ nodes }: { nodes: Node[] }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<Daily>()
  const [error, setError] = useState(false)
  const [attempt, refresh] = useState(0)
  const [index, select] = useState(6)
  const [focus, setFocus] = useState("")
  const eligible = nodes.filter(n => showsTraffic(n) && (!n.apiBase || n.apiBase === location.origin))
  const turnstile = Boolean(eligible[0]?.siteConfig?.turnstile_enabled)
  useEffect(() => {
    if (!open) return
    let active = true
    setData(undefined)
    setError(false)
    const load = async () => {
      const res = await httpRequest<Daily>("GET", "", "/api/traffic/daily", undefined, {
        includeAuth: true, includeTurnstile: turnstile, includeTurnstileToken: turnstile,
        includeTurnstileVerified: turnstile, timeoutMs: 20000,
      })
      if (!active) return
      if (res.data?.dates?.length === 7 && res.data.values) {
        setData(res.data)
        setError(false)
      } else setError(true)
    }
    void load()
    return () => { active = false }
  }, [open, attempt, turnstile])

  if (!eligible.length) return null
  const selected = eligible.find(n => n.id === focus)
  const scope = selected ? [selected] : eligible
  const point = (n: Node, i: number) => data?.values[n.rawId]?.[i]
  const series = data?.dates.map((date,i) => {
    const samples = scope.map(n => point(n,i)).filter((p): p is Point => Boolean(p))
    const down = samples.reduce((sum,p) => sum+p.down,0)
    const up = samples.reduce((sum,p) => sum+p.up,0)
    return {date, down, up, usage: down+up, count: samples.length,
      partial: samples.length < scope.length || samples.some(p => p.partial)}
  }) ?? []
  const day = series[index]
  const peak = Math.max(1,...series.map(p => p.usage))
  const label = t("流量统计")
  const grid = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[minmax(0,1.6fr)_1fr_1fr_1fr_1.7fr_1fr_1fr]"
  return <>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm hover:bg-secondary",open && "bg-secondary")}>
      <ChartColumn size={15}/>{label}<ChevronDown size={14} className={open ? "rotate-180" : ""}/>
    </button>
    {open && <section aria-label={label} className="order-last mt-1 w-full min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <select className="max-w-[66%] truncate bg-card text-sm font-medium" aria-label={t("节点")} value={selected?.id ?? ""} onChange={e => setFocus(e.target.value)}>
          <option value="">{t("全部可见节点")} · {eligible.length}</option>
          {eligible.map(n=><option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
        <button type="button" aria-label={t("刷新")} onClick={()=>{setError(false);refresh(a=>a+1)}} className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
          {data && new Date(data.asOf+28800000).toISOString().slice(11,16)+" UTC+8"}<RefreshCw size={14}/>
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-hot">{t("流量读取失败，请点击刷新重试。")}</p>}
      {!day && !error && <p className="py-6 text-sm">{t("加载中…")}</p>}
      {day && <>
        <div className="my-4 grid items-center gap-3 md:grid-cols-[1fr_2fr]">
          <div>
            <div className="text-xs text-muted-foreground">{day.date} · UTC+8 {day.partial && t("· 记录不完整")}</div>
            <div className="tnum my-1 text-2xl font-medium">{day.count?bytes(day.usage,2):"—"}</div>
            <div className="flex flex-wrap gap-x-4 text-xs">
              <span><b style={{color:"var(--rx)"}}>↓</b> {t("下载")} {day.count?bytes(day.down):"—"}</span>
              <span><b style={{color:"var(--tx)"}}>↑</b> {t("上传")} {day.count?bytes(day.up):"—"}</span>
            </div>
          </div>
          <div className="flex items-end gap-1">
            {series.map((d,i)=><button key={d.date} type="button" aria-pressed={index===i} onClick={()=>select(i)}
              title={d.date+" · "+(d.count?bytes(d.usage,2):"—")}
              className={cn("min-w-0 flex-1 rounded-md py-2 text-center text-[11px] hover:bg-secondary",index===i?"bg-secondary font-semibold ring-1 ring-inset ring-foreground/20":"text-muted-foreground")}>
              <span className="tnum mb-1 hidden sm:block">{d.count?bytes(d.usage):"—"}</span>
              <div className="mx-auto mb-2 flex h-16 w-1/2 max-w-12 flex-col justify-end overflow-hidden rounded-sm">
                {d.count ? <>
                  <div style={{height:(100*d.up/peak)+"%",background:"var(--tx)"}}/>
                  <div style={{height:(100*d.down/peak)+"%",background:"var(--rx)"}}/>
                </> : "—"}
              </div>
              {i===6?t("今天"):d.date.slice(5).replace("-","/")}{d.partial?"*":""}
            </button>)}
          </div>
        </div>
        <div className={cn(grid,"hidden border-t py-2 text-right text-xs text-muted-foreground md:grid")}>
          <span className="text-left">{t("节点")}</span><span>{t("下载")}</span><span>{t("上传")}</span>
          <span>{t("当日合计")}</span><span>{t("本期已用 / 额度")}</span><span>{t("剩余")}</span><span>{t("重置")}</span>
        </div>
        {[...scope].sort((a,b)=>total(point(b,index))-total(point(a,index))).map(n=>{
          const p=point(n,index), limit=n.traffic_limit, used=monthUsage(n)
          const reset=limit?nextTrafficReset(n.traffic_reset_day):null
          return <div key={n.id} className={cn(grid,"tnum border-t py-2.5 text-right text-xs sm:text-sm")}>
            <button type="button" className="truncate text-left font-medium hover:underline" title={n.name} onClick={()=>setFocus(selected?"":n.id)}>{n.name}</button>
            <span className="max-md:col-span-2 max-md:row-start-2 max-md:text-left max-md:text-muted-foreground">
              <span className="md:hidden">↓ </span>{p?bytes(p.down):"—"}
              <span className="md:hidden">　↑ {p?bytes(p.up):"—"}</span>
            </span>
            <span className="max-md:hidden">{p?bytes(p.up):"—"}</span>
            <strong className="font-semibold">{p?bytes(total(p))+(p.partial?"*":""):"—"}</strong>
            <span className="max-md:col-span-2 max-md:text-left">
              <span className="md:hidden">{t("本期")+" "}</span>{limit?pair(used,limit):bytes(used)}
            </span>
            <span className={cn("max-md:text-left",limit>0 && used>=limit*.9 && "text-hot")}>
              <span className="md:hidden">{t("剩余")+" "}</span>{limit?bytes(Math.max(0,limit-used)):"—"}
            </span>
            <span className="text-muted-foreground" title={reset?.date}><span className="md:hidden">{t("重置")+" "}</span>{reset?reset.date.slice(5).replace("-","/"):"—"}</span>
          </div>
        })}
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t("每日合计为下载加上传，账期用量按各节点的计费方式计算。* 记录不完整，— 暂无数据。")}</p>
      </>}
    </section>}
  </>
}
