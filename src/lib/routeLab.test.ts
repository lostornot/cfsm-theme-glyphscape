import { describe, it, expect } from "vitest"
import { routeAttribute, routeCell, type LabRoute } from "./routeLab"
const r = (route: string[], isp="cm", extra: Partial<LabRoute>={}): LabRoute => ({route,isp,family:6,city:"bj",direction:"in",reached:true,at:"2026-12-16T00:00:00Z",rtt:42,job:"test",...extra})
describe("route matrix", () => {
  it("prefers observed backbone instead of access or transit", () => {
    expect(routeAttribute(r(["CMNET","CMI","NTT"]))).toBe("CMI")
    expect(routeAttribute(r(["AS133033","CMIN2","CMNET"]))).toBe("CMIN2")
    expect(routeAttribute(r(["AS4808","\u8054\u901a4837","NTT"],"cu"))).toBe("4837")
    expect(routeAttribute(r(["\u7535\u4fe1163","CN2"],"ct"))).toBe("CN2")
    expect(routeAttribute(r(["CMNET","NTT"]))).toBeUndefined()
  })
  it("classifies actual transit regardless of destination ISP", () => {
    expect(routeAttribute(r(["AS149513","AS10099","AS9929","CMNET"],"cm",{direction:"out"}))).toBe("9929")
    expect(routeAttribute(r(["AS149513","AS10099","AS9929","AS4134"],"ct",{direction:"out"}))).toBe("9929")
    expect(routeAttribute(r(["AS133033","AS58807","CMNET","AS4837"],"cu",{direction:"out"}))).toBe("CMIN2")
    expect(routeAttribute(r(["AS4134","AS9929","AS58807","AS149513"],"ct",{direction:"in"}))).toBe("CMIN2")
  })
  it("distinguishes stack and direction; marks different cities", () => {
    const routes=[r(["CMI"]),r(["CMIN2"],"cm",{city:"sh",at:"2026-12-15T00:00:00Z"}),r(["CMIN2"],"cm",{direction:"out"})]
    expect(routeCell(routes,6,"cm","in")).toMatchObject({label:"CMI",conflict:true})
    expect(routeCell(routes,6,"cm","out")).toMatchObject({label:"CMIN2",conflict:false})
    expect(routeCell(routes,4,"cm","in").label).toBeUndefined()
  })
})
