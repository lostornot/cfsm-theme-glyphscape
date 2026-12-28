import { useEffect, useRef, useState, type PointerEvent } from "react"
import { ChevronDown, ChartColumn, RefreshCw } from "lucide-react"
import type { Node } from "@/lib/api"
import { httpRequest } from "@/lib/cfsmHttp"
import { nextTrafficReset } from "@/lib/format"
import { t } from "@/lib/i18n"
import { monthUsage, showsTraffic } from "./NodeCard"
import { Flag, flagFile, hasFlag } from "./Flag"
import { cn } from "@/lib/utils"

import "./TrafficStats.css"

const amount = (value:number) => (value / 1024 ** 3).toFixed(2)
export const trafficGB = (value:number) => amount(value) + " GB"

type Point = { down: number | null; up: number | null; partial: boolean; cycle?: {rx:number;tx:number} | null }
type Mode = "daily" | "cycle"
function emoji(code:string) {
  return hasFlag(code) ? String.fromCodePoint(...Array.from(flagFile(code).toUpperCase(), c => c.charCodeAt(0)+127397))+" " : ""
}

export function history(points:(Point|null)[], node:Node) {
  return points.map(p=>{
    const daily=p && p.down!=null && p.up!=null ? {down:p.down,up:p.up,partial:p.partial} : null
    const cycle=p?.cycle ? monthUsage({...node,month_used:undefined,month_rx:p.cycle.rx,month_tx:p.cycle.tx}) : null
    return {daily,cycle}
  })
}
type Daily = { dates: string[]; values: Record<string, (Point | null)[]>; asOf: number }
const total = (p: {down:number;up:number} | null | undefined) => p ? p.down + p.up : -1

const short=(date:string)=>date.slice(5).replace("-","/")

function DailyDetails({detail,dates,index,choose}:{
  detail:ReturnType<typeof history>; dates:string[]; index:number; choose:(i:number)=>void
}) {
  const list = useRef<HTMLTableSectionElement>(null)
  const [more,setMore] = useState(false)
  useEffect(()=>{
    const body=list.current!
    const update=()=>setMore(body.scrollTop+body.clientHeight < body.scrollHeight-1)
    update()
    body.addEventListener("scroll",update)
    window.addEventListener("resize",update)
    return ()=>{
      body.removeEventListener("scroll",update)
      window.removeEventListener("resize",update)
    }
  },[dates])
  useEffect(()=>{
    const body=list.current!
    const row=body.querySelector("tr[aria-current]")
    if (!row) return
    const visible=body.getBoundingClientRect(), target=row.getBoundingClientRect()
    if (target.top<visible.top) body.scrollTop+=target.top-visible.top
    else if (target.bottom>visible.bottom) body.scrollTop+=target.bottom-visible.bottom
  },[index,dates])
  return <div className="traffic-days" data-more={more}>
    <table className="tnum">
      <thead className="text-xs text-muted-foreground"><tr>
        <th className="text-left font-medium">{t("日期")}</th>
        <th className="font-medium">{t("当天用量")}</th>
      </tr></thead>
      <tbody ref={list}>
        {detail.map((row,i)=>row.daily && <tr key={dates[i]} aria-current={i===index?"date":undefined} onClick={()=>choose(i)}>
          <td className="text-left"><button type="button">{short(dates[i])}</button></td>
          <td>{trafficGB(total(row.daily))}</td>
        </tr>).reverse()}
      </tbody>
    </table>
    {more && <ChevronDown size={14} aria-hidden="true" className="pointer-events-none absolute bottom-0 left-1/2 z-10 -translate-x-1/2 text-muted-foreground/70"/>}
  </div>
}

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
  const point = (n:Node,i:number) => rows.get(n.id)?.[i]?.daily
  const series = dates.map((date,i) => {
    const samples = scope.flatMap(n => {
      const p=point(n,i)
      return p?[p]:[]
    })
    const usage = samples.reduce((sum,p) => sum+total(p),0)
    const cycle=detail?.[i].cycle
    if (mode==="cycle") return {date,usage:cycle??0,count:cycle==null?0:1,partial:false}
    return {date, usage, count: samples.length,
      partial: samples.length < scope.length || samples.some(p => p.partial)}
  })
  const recorded = series.filter(d=>d.count>0)
  const sum = recorded.reduce((acc,d)=>acc+d.usage,0)
  const labels = {daily:t("每日使用"),cycle:t("累计已用")}
  const modes:Mode[]=["daily","cycle"]
  const tab=(active:boolean)=>cn("rounded-md px-2 py-1.5 text-xs",active?"bg-card font-medium shadow-sm":"text-muted-foreground hover:text-foreground")
  const day = series[index]
  const peak = Math.max(1,...series.map(p => p.usage))
  const label = t("流量统计")
  const grid = cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1",
    detail ? "md:grid-cols-[minmax(0,1.5fr)_minmax(160px,2fr)_minmax(90px,1fr)_minmax(60px,0.7fr)] md:gap-x-4" : "md:grid-cols-[minmax(0,2.4fr)_minmax(94px,1fr)_minmax(165px,2.1fr)_minmax(94px,1fr)_minmax(54px,0.7fr)]")
  const allLabel=t("全部可见节点")+" · "+eligible.length
  return <>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className={cn(
        "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-[34px] md:text-xs",
        open
          ? "border-foreground/50 bg-secondary text-foreground"
          : "bg-card text-foreground hover:border-ring",
      )}>
      <ChartColumn size={14}/>{label}<ChevronDown size={14} className={cn("text-muted-foreground transition-transform", open && "rotate-180")}/>
    </button>
    {open && <section aria-label={label} className={cn("order-last mt-1 w-full min-w-0 rounded-xl border bg-card p-4 sm:p-5",detail && "traffic-single")}>
      <div className="flex items-center justify-between gap-2">
        <label className="relative -ml-2 inline-flex min-w-0 max-w-[65%] items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-secondary focus-within:ring-1">
          {selected && <Flag code={selected.country} apiBase={selected.apiBase}/>}
          <span aria-hidden="true" className="truncate">{selected?.name ?? allLabel}</span>
          <ChevronDown size={14} className="shrink-0" aria-hidden="true"/>
          <select className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={t("节点")} value={selected?.id ?? ""} onChange={e => {setFocus(e.target.value);setView("daily")}}>
          <option value="">{allLabel}</option>
          {eligible.map(n=><option key={n.id} value={n.id}>{emoji(n.country)}{n.name}</option>)}
          </select>
        </label>
        <button type="button" aria-label={t("刷新")} onClick={()=>{setError(false);refresh(a=>a+1)}} className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
          {data && new Date(data.asOf+28800000).toISOString().slice(11,16)+" UTC+8"}<RefreshCw size={14}/>
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-hot">{t("流量读取失败，请点击刷新重试。")}</p>}
      {!day && !error && <p className="py-6 text-sm">{t("加载中…")}</p>}
      {day && <>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{t("近 30 天")}</span>
          {selected && <div className="inline-flex rounded-lg bg-secondary p-0.5">{modes.map(m=><button type="button" key={m} aria-pressed={mode===m} className={tab(mode===m)} onClick={()=>setView(m)}>{labels[m]}</button>)}</div>}
        </div>
        <div className="traffic-plot my-4 grid items-center gap-8 md:gap-3 md:grid-cols-[1fr_2fr]">
          <div>
            <div className="text-xs text-muted-foreground">{day.date} · UTC+8 {day.count>0 && day.partial && t("· 记录不完整")}</div>
            <div className="tnum my-1 text-2xl font-medium">{day.count?trafficGB(day.usage):"—"}</div>
            <div className="tnum mt-1 text-xs text-muted-foreground">
              {mode==="daily"
                ? t("已记录 {n} 天 · 合计 {amount}",{n:recorded.length,amount:recorded.length?trafficGB(sum):"—"})
                : t("最新 {amount} · {n} 个数据点",{amount:recorded.length?trafficGB(recorded[recorded.length-1].usage):"—",n:recorded.length})}
            </div>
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
              {short(day.date)} · {day.count?trafficGB(day.usage):"—"}
            </span>}
            {series.map((d,i)=><button key={d.date} type="button" aria-pressed={index===i} data-date={d.date} aria-label={d.date+" · "+(d.count?trafficGB(d.usage):"—")} onClick={()=>{endPreview();setIndex(i)}}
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
          {!detail && <span>{t("当日合计")}</span>}<span>{t("本期已用 / 额度")}</span><span>{t("剩余")}</span><span>{t("重置")}</span>
        </div>
        {scope.map(n=>{
          const p=point(n,index), limit=n.traffic_limit, used=monthUsage(n)
          const reset=limit?nextTrafficReset(n.traffic_reset_day):null
          return <div key={n.id} className={cn(grid,"tnum border-t py-2.5 text-right text-xs lg:text-sm")}>
            <button type="button" className={cn("flex min-w-0 items-center gap-1.5 text-left font-medium hover:underline",detail && "max-md:col-span-2")} title={n.name} onClick={()=>{setFocus(selected?"":n.id);setView("daily")}}><Flag code={n.country} apiBase={n.apiBase}/><span className="truncate">{n.name}</span></button>
            {!detail && <strong className="font-semibold">{p?trafficGB(total(p)):"—"}</strong>}
            <span className="max-md:col-span-2 max-md:text-left">
              <span className="md:hidden">{t("本期")+" "}</span>{limit?amount(used)+" / "+trafficGB(limit):trafficGB(used)}
            </span>
            <span className={cn("max-md:text-left",limit>0 && used>=limit*.9 && "text-hot")}>
              <span className="md:hidden">{t("剩余")+" "}</span>{limit?trafficGB(Math.max(0,limit-used)):"—"}
            </span>
            <span className="text-muted-foreground" title={reset?.date}><span className="md:hidden">{t("重置")+" "}</span>{reset?reset.date.slice(5).replace("-","/"):"—"}</span>
          </div>
        })}
        {detail && selected && <DailyDetails key={selected.id} detail={detail} dates={dates} index={index}
          choose={i=>{setView("daily");setIndex(i)}}/>}
      </>}
    </section>}
  </>
}
