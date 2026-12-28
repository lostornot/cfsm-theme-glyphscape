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
  const fixture={asOf:Date.now(),dates:Array.from({length:7},(_,i)=> "2026-12-2"+i),values:{a:[null,null,null,null,null,p,p],b:[null,null,null,null,null,null,p]}}
  vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify(fixture),{headers:{"content-type":"application/json"}})))
  const el=document.createElement("div")
  const root=createRoot(el)
  try {
    const nodes=["a","b","hidden"].map(id=>({rawId:id,id,name:id,month_used:unit,traffic_limit:10*unit,sysConfig:{show_tf:id!=="hidden"}} as Node))
    await act(async()=>root.render(<TrafficStats nodes={nodes}/>))
    expect(fetch).not.toHaveBeenCalled()
    await act(async()=>el.querySelector("button")!.click())
    expect(el.textContent).toContain("6.00 GB")
    expect(el.textContent).not.toContain("hidden")
    await act(async()=>el.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")[5].click())
    expect(el.textContent).toContain("3.00 GB")
    await act(async()=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent==="b")!.click())
    expect(el.querySelector("strong")?.textContent).toBe("—")
    expect(fetch).toHaveBeenCalledTimes(1)
  } finally {
    await act(async()=>root.unmount())
    vi.unstubAllGlobals()
  }
})
