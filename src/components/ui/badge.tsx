import * as React from "react"

import { cn } from "@/lib/utils"

// Quiet borderless rounded-rectangle status/metadata badge, visually distinct
// from bordered interactive toolbar controls. Gap, weight and colour are the
// caller's (cn does not merge).
function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex w-fit shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-secondary/80 px-2 py-0.5 text-xs whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3",
        className
      )}
      {...props}
    />
  )
}

export { Badge }
