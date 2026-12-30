import { useState } from "react"
import { motion } from "motion/react"

import { cn } from "@/lib/utils"

interface WindArrowProps {
  /** Compass bearing the wind blows from, as forecasts report it */
  from: number
  size: number
  className?: string
}

/** Points the way the wind is blowing, and turns the short way round when it changes. */
export function WindArrow({ from, size, className }: WindArrowProps) {
  const [prev, setPrev] = useState(from)
  const [angle, setAngle] = useState(from + 180)
  if (from !== prev) {
    setPrev(from)
    setAngle(angle + ((((from + 180 - angle) % 360) + 540) % 360) - 180)
  }

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cn("block shrink-0", className)}
      initial={false}
      animate={{ rotate: angle }}
      transition={{ type: "spring", bounce: 0, duration: 0.5 }}
      aria-hidden="true"
    >
      <path d="M12 2 19 21 12 17 5 21Z" />
    </motion.svg>
  )
}
