import { useEffect, useRef, useState, type PointerEvent } from "react"
import { ChevronDown, ChartColumn, RefreshCw } from "lucide-react"
import type { Node } from "@/lib/api"
import { httpRequest } from "@/lib/cfsmHttp"
import { bytes, nextTrafficReset, pair } from "@/lib/format"
import { t } from "@/lib/i18n"
import { monthUsage, showsTraffic } from "./NodeCard"
import { Flag, flagFile, hasFlag } from "./Flag"
import { cn } from "@/lib/utils"

type Point = { down: number | null; up: number | null; partial: boolean; cycle?: {rx:number;tx:number} | null }
type Mode = "daily" | "running" | "cycle"
function emoji(code:string) {
  return hasFlag(code) ? String.fromCodePoint(...Array.from(flagFile(code).toUpperCase(), c => c.charCodeAt(0)+127397))+" " : ""
}

export function history(points:(Point|null)[], node:Node) {
  let down=0, up=0, days=0, partial=false
  return points.map(p=>{
    const daily=p && p.down!=null && p.up!=null ? {down:p.down,up:p.up,partial:p.partial} : null
    if (daily) { down+=daily.down; up+=daily.up; days++ }
    partial ||= !daily || daily.partial
    const cycle=p?.cycle ? monthUsage({...node,month_used:undefined,month_rx:p.cycle.rx,month_tx:p.cycle.tx}) : null
    return {carried:days?{down,up,partial}:null,daily,running:daily ? {down,up,partial} : null,cycle,days}
  })
}
type Daily = { dates: string[]; values: Record<string, (Point | null)[]>; asOf: number }
const total = (p: {down:number;up:number} | null | undefined) => p ? p.down + p.up : -1

export function TrafficStats({ nodes }: { nodes: Node[] }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<Daily>()
  const [error, setError] = useState(false)
  const [attempt, refresh] = useState(0)
  const [selectedDay, setIndex] = useState(29)
  const [preview, setPreview] = useState<number | null>(null)
  const pointer = useRef<number | null>(null)
  const index = preview ?? selectedDay

  function dayAt(e: PointerEvent<HTMLDivElement>) {
    const {left,width} = e.currentTarget.getBoundingClientRect()
    return Math.min(29,Math.max(0,Math.floor(30*(e.clientX-left)/width)))
  }

  function endPreview() {
    pointer.current = null
    setPreview(null)
  }
  const [view, setView] = useState<Mode>("daily")
  const [focus, setFocus] = useState("")
  const eligible = nodes.filter(n => showsTraffic(n) && (!n.apiBase || n.apiBase === location.origin))
  const turnstile = Boolean(eligible[0]?.siteConfig?.turnstile_enabled)
  useEffect(() => {
    endPreview()
    if (!open) return
    let active = true
    setData(undefined)
    setError(false)
    const load = async () => {
      const res = await httpRequest<Daily>("GET", "", "/api/traffic/daily?days=30", undefined, {
        includeAuth: true, includeTurnstile: turnstile, includeTurnstileToken: turnstile,
        includeTurnstileVerified: turnstile, timeoutMs: 20000,
      })
      if (!active) return
      if (res.data?.dates?.length === 30 && res.data.values) {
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
  const mode = !selected && view==="cycle" ? "daily" : view
  const dates = data?.dates ?? []
  const rows = new Map(scope.map(n=>[n.id,history(dates.map((_,i)=>data?.values[n.rawId]?.[i] ?? null),n)]))
  const detail=selected ? rows.get(selected.id) : undefined
  const point = (n:Node,i:number) => {
    const row=rows.get(n.id)?.[i]
    return mode==="running" ? (selected?row?.running:row?.carried) : row?.daily
  }
  const series = dates.map((date,i) => {
    const missing=mode==="running" && !scope.some(n=>rows.get(n.id)?.[i].daily)
    const samples = missing?[]:scope.flatMap(n => {
      const p=point(n,i)
      return p?[p]:[]
    })
    const usage = samples.reduce((sum,p) => sum+total(p),0)
    const cycle=detail?.[i].cycle
    if (mode==="cycle") return {date,usage:cycle??0,count:cycle==null?0:1,partial:false}
    return {date, usage, count: samples.length,
      partial: samples.length < scope.length || samples.some(p => p.partial)}
  })
  const labels = {daily:t("每日"),running:t("区间累计"),cycle:t("账期已用")}
  const modes:Mode[]=selected?["daily","running","cycle"]:["daily","running"]
  const tab=(active:boolean)=>cn("rounded-md px-2 py-1.5 text-xs",active?"bg-card font-medium shadow-sm":"text-muted-foreground hover:text-foreground")
  const short=(date:string)=>date.slice(5).replace("-","/")
  const day = series[index]
  const peak = Math.max(1,...series.map(p => p.usage))
  const label = t("流量统计")
  const grid = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[minmax(0,2.4fr)_1fr_2.1fr_1fr_1fr]"
  return <>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm hover:bg-secondary",open && "bg-secondary")}>
      <ChartColumn size={15}/>{label}<ChevronDown size={14} className={open ? "rotate-180" : ""}/>
    </button>
    {open && <section aria-label={label} className="order-last mt-1 w-full min-w-0 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <select className="max-w-[66%] truncate bg-card text-sm font-medium" aria-label={t("节点")} value={selected?.id ?? ""} onChange={e => {setFocus(e.target.value);if(!e.target.value && view==="cycle")setView("daily")}}>
          <option value="">{t("全部可见节点")} · {eligible.length}</option>
          {eligible.map(n=><option key={n.id} value={n.id}>{emoji(n.country)}{n.name}</option>)}
        </select>
        <button type="button" aria-label={t("刷新")} onClick={()=>{setError(false);refresh(a=>a+1)}} className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
          {data && new Date(data.asOf+28800000).toISOString().slice(11,16)+" UTC+8"}<RefreshCw size={14}/>
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-hot">{t("流量读取失败，请点击刷新重试。")}</p>}
      {!day && !error && <p className="py-6 text-sm">{t("加载中…")}</p>}
      {day && <>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{t("近 30 天")}</span>
          <div className="inline-flex rounded-lg bg-secondary p-0.5">{modes.map(m=><button type="button" key={m} aria-pressed={mode===m} className={tab(mode===m)} onClick={()=>setView(m)}>{labels[m]}</button>)}</div>
        </div>
        <div className="my-4 grid items-center gap-3 md:grid-cols-[1fr_2fr]">
          <div>
            <div className="text-xs text-muted-foreground">{mode==="running" && short(dates[0])+" – "}{day.date} · UTC+8 {day.partial && t("· 记录不完整")}</div>
            <div className="tnum my-1 text-2xl font-medium">{day.count?bytes(day.usage,2):"—"}</div>
            {mode==="cycle" && <p className="text-xs text-muted-foreground">{t("按套餐重置日重新计数")}</p>}
            {mode==="running" && detail && <div className="mt-1 text-xs text-muted-foreground">{t("已记录 {n} 天",{n:detail[index].days})}</div>}
          </div>
          <div className="min-w-0">
          <div className="relative flex touch-pan-y items-end select-none"
            onPointerDown={e=>{
              if (!e.isPrimary || e.button!==0) return
              pointer.current=e.pointerId
              e.currentTarget.setPointerCapture(e.pointerId)
              setPreview(dayAt(e))
            }}
            onPointerMove={e=>{
              if (pointer.current===e.pointerId || (pointer.current===null && e.pointerType==="mouse")) setPreview(dayAt(e))
            }}
            onPointerUp={e=>{
              if (pointer.current!==e.pointerId) return
              setIndex(dayAt(e))
              pointer.current=null
              if (e.pointerType!=="mouse") setPreview(null)
            }}
            onPointerLeave={()=>{if (pointer.current===null) setPreview(null)}}
            onPointerCancel={endPreview}
            onLostPointerCapture={e=>{if (pointer.current===e.pointerId) endPreview()}}>
            {preview!==null && <span role="tooltip"
              className="tnum pointer-events-none absolute bottom-full z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-sm"
              style={{left:"clamp(5rem, "+(100*(index+.5)/series.length)+"%, 100% - 5rem)"}}>
              {short(day.date)} · {day.count?bytes(day.usage,2)+(day.partial?"*":""):"—"}
            </span>}
            {series.map((d,i)=><button key={d.date} type="button" aria-pressed={index===i} data-date={d.date} aria-label={d.date+" · "+(d.count?bytes(d.usage,2):"—")} onClick={()=>{endPreview();setIndex(i)}}
              className={cn("min-w-0 flex-1 rounded-md py-2 text-center text-[11px] hover:bg-secondary",index===i?"bg-secondary font-semibold ring-1 ring-inset ring-foreground/20":"text-muted-foreground")}>
              <span className="mx-auto flex h-24 w-3/4 max-w-12 flex-col justify-end">
                {d.count ? <span className="rounded-[4px]" style={{height:(100*d.usage/peak)+"%",background:"var(--rx)"}}/>
                  : <span className="h-px bg-muted-foreground/40"/>}
              </span>
            </button>)}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">{[0,7,14,21,29].map(i=><span key={i}>{i===29?t("今天"):short(dates[i])}</span>)}</div>
          </div>
        </div>
        <div className={cn(grid,"hidden border-t py-2 text-right text-xs text-muted-foreground md:grid")}>
          <span className="text-left">{t("节点")}</span>
          <span>{mode==="running"?labels.running:t("当日合计")}</span><span>{t("本期已用 / 额度")}</span><span>{t("剩余")}</span><span>{t("重置")}</span>
        </div>
        {scope.map(n=>{
          const p=point(n,index), limit=n.traffic_limit, used=monthUsage(n)
          const reset=limit?nextTrafficReset(n.traffic_reset_day):null
          return <div key={n.id} className={cn(grid,"tnum border-t py-2.5 text-right text-xs lg:text-sm")}>
            <button type="button" className="flex min-w-0 items-center gap-1.5 text-left font-medium hover:underline" title={n.name} onClick={()=>{setFocus(selected?"":n.id);if(selected && view==="cycle")setView("daily")}}><Flag code={n.country} apiBase={n.apiBase}/><span className="truncate">{n.name}</span></button>
            <strong className="font-semibold">{p?bytes(total(p),2)+(p.partial?"*":""):"—"}</strong>
            <span className="max-md:col-span-2 max-md:text-left">
              <span className="md:hidden">{t("本期")+" "}</span>{limit?pair(used,limit):bytes(used)}
            </span>
            <span className={cn("max-md:text-left",limit>0 && used>=limit*.9 && "text-hot")}>
              <span className="md:hidden">{t("剩余")+" "}</span>{limit?bytes(Math.max(0,limit-used)):"—"}
            </span>
            <span className="text-muted-foreground" title={reset?.date}><span className="md:hidden">{t("重置")+" "}</span>{reset?reset.date.slice(5).replace("-","/"):"—"}</span>
          </div>
        })}
        {detail && <div className="mt-2 max-h-72 overflow-auto border-y">
          <table className="tnum w-full text-right text-[11px] sm:text-sm">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground"><tr>
              {[t("日期"),labels.daily,labels.running,labels.cycle].map(k=><th key={k} className="py-2 font-medium first:text-left">{k}</th>)}
            </tr></thead>
            <tbody>{detail.map((row,i)=><tr key={dates[i]} className={cn("cursor-pointer border-t hover:bg-secondary",index===i && "bg-secondary")} onClick={()=>setIndex(i)}>
              <td className="py-2 text-left"><button type="button">{short(dates[i])}</button></td>
              {[row.daily,row.running].map((p,j)=><td key={j}>{p?bytes(total(p),2)+(p.partial?"*":""):"—"}</td>)}
              <td>{row.cycle==null?"—":bytes(row.cycle,2)}</td>
            </tr>).reverse()}</tbody>
          </table>
        </div>}
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t("区间累计从所选范围首日加到选中日期，跨账期不清零。")} {t("每日合计为下载加上传，账期用量按各节点的计费方式计算。* 记录不完整，— 暂无数据。")}</p>
      </>}
    </section>}
  </>
}
