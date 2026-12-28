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
  const p={up:unit,down:2*unit,partial:false,cycle:{rx:4*unit,tx:unit}}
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
    expect(el.textContent).toContain("9.00 GB")
    await act(async()=>el.querySelector<HTMLButtonElement>('button[title="a"]')!.click())
    const modes=el.querySelectorAll<HTMLButtonElement>("button[aria-pressed]:not([data-date])")
    expect(modes).toHaveLength(2)
    expect(el.querySelector("strong")).toBeNull()
    expect(el.textContent).toContain("1.00 / 10.00 GB")
    expect(el.querySelector("tbody tr[aria-current]")?.textContent).toBe("12/293.00 GB")
    expect(el.textContent).toContain("6.00 GB")
    expect(el.querySelectorAll("thead th")).toHaveLength(2)
    expect(el.querySelectorAll("tbody tr")).toHaveLength(2)
    expect(el.querySelector("tbody tr")?.textContent).toBe("12/303.00 GB")
    await act(async()=>modes[1].click())
    expect(el.textContent).toContain("5.00 GB")
    expect(el.querySelectorAll("tbody td")).toHaveLength(4)
    expect(el.querySelector("tbody tr")?.textContent).toBe("12/303.00 GB")
    expect(el.textContent).not.toContain("*")
    expect(fetch).toHaveBeenCalledTimes(1)
  } finally {
    await act(async()=>root.unmount())
    vi.unstubAllGlobals()
  }
})

test("daily usage stays separate from billing resets and missing samples",async()=>{
 const {history}=await import("./TrafficStats")
 const rows=history([{down:6,up:4,partial:false,cycle:{rx:8,tx:14}},null,
  {down:2,up:1,partial:false,cycle:{rx:2,tx:1}}],{traffic_mode:"up",month_used:999} as Node)
 expect(rows[0].cycle).toBe(14)
 expect(rows[1].daily).toBeNull()
 expect(rows[2].daily).toEqual({down:2,up:1,partial:false})
 expect(rows[2].cycle).toBe(1)

})

test("all traffic figures use GB with two decimals", async()=>{
  const {trafficGB}=await import("./TrafficStats")
  expect(trafficGB(450.50*1024**2)).toBe("0.44 GB")
  expect(trafficGB(0)).toBe("0.00 GB")
  expect(trafficGB(1024**4)).toBe("1024.00 GB")
})
