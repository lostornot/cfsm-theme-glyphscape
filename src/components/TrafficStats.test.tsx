// @vitest-environment jsdom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { test, expect, vi } from "vitest"
import type { Node } from "@/lib/api"

test("daily transfer loads on demand, keeps hidden nodes out and switches day and node without polling", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true)
  vi.stubGlobal("matchMedia",()=>({ matches:false,addEventListener(){},removeEventListener(){} }))
  const { TrafficStats } = await import("./TrafficStats")
  const unit=1024**3
  const p={up:unit,down:2*unit,partial:false}
  const fixture={asOf:Date.now(),dates:Array.from({length:30},(_,i)=> "2026-12-"+String(i+1).padStart(2,"0")),values:{a:[...Array(28).fill(null),p,p],b:[...Array(29).fill(null),p]}}
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify(fixture),{headers:{"content-type":"application/json"}})))
  const el=document.createElement("div")
  const root=createRoot(el)
  try {
    const nodes=["b","a","hidden"].map(id=>({rawId:id,id,name:id,month_used:unit,traffic_limit:10*unit,sysConfig:{show_tf:id!=="hidden"}} as Node))
    await act(async()=>root.render(<TrafficStats nodes={nodes}/>))
    expect(fetch).not.toHaveBeenCalled()
    await act(async()=>el.querySelector("button")!.click())
    expect(el.textContent).toContain("6.00 GB")
    expect(el.textContent).not.toContain("hidden")
    await act(async()=>el.querySelectorAll<HTMLButtonElement>("button[data-date]")[28].click())
    expect(el.textContent).toContain("3.00 GB")
    const order=()=>Array.from(el.querySelectorAll("button[title]:not([data-date])"),b=>b.textContent)
    expect(order()).toEqual(["b","a"])
    expect(el.querySelectorAll("button[data-date]")).toHaveLength(30)
    const modes=el.querySelectorAll<HTMLButtonElement>("button[aria-pressed]:not([data-date])")
    expect(modes).toHaveLength(2)
    await act(async()=>modes[1].click())
    expect(order()).toEqual(["b","a"])
    await act(async()=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent==="b")!.click())
    expect(el.querySelector("strong")?.textContent).toBe("—")
    expect(el.querySelectorAll("tbody tr")).toHaveLength(30)
    expect(el.textContent).not.toContain("*")
    expect(fetch).toHaveBeenCalledTimes(1)
  } finally {
    await act(async()=>root.unmount())
    vi.unstubAllGlobals()
  }
})

test("range totals survive billing resets and flag gaps without inventing usage",async()=>{
 const {history}=await import("./TrafficStats")
 const rows=history([{down:6,up:4,partial:false,cycle:{rx:8,tx:14}},null,
  {down:2,up:1,partial:false,cycle:{rx:2,tx:1}}],{traffic_mode:"up",month_used:999} as Node)
 expect(rows[0].cycle).toBe(14)
 expect(rows[1].running).toBeNull()
 expect(rows[2].running).toEqual({down:8,up:5,partial:true})
 expect(rows[2].cycle).toBe(1)
 expect(rows[2].days).toBe(2)
})
