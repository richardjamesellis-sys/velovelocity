import * as React from "react"
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react"

import { project } from "@/lib/utils"

/** Movement that turns a press on the handle into a drag */
const DRAG_THRESHOLD = 6

const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max)

interface PanelProps {
  /** Phones only: elsewhere the panel stays put and the handle is hidden */
  canLower: boolean
  lowered: boolean
  onLoweredChange: (lowered: boolean) => void
  /** Height the map should gain below its usual edge, so it's there when the panel uncovers it */
  onUncover: (px: number) => void
  /** Stays in view when the panel is lowered */
  header: React.ReactNode
  children: React.ReactNode
}

/**
 * The main panel. On phones it can be lowered out of the way by tapping the
 * handle or dragging the header, leaving the header on screen to pull back up.
 */
export function Panel({ canLower, lowered, onLoweredChange, onUncover, header, children }: PanelProps) {
  const panelRef = React.useRef<HTMLElement>(null)
  const bodyRef = React.useRef<HTMLDivElement>(null)
  const bodyId = React.useId()
  const reduceMotion = useReducedMotion()

  const y = useMotionValue(0)
  const travel = useMotionValue(0)
  // Gone by the time the panel is down, so no sliver shows under the header
  const bodyOpacity = useTransform([y, travel], ([at, max]: number[]) => (max ? 1 - clamp(at / max, 1) ** 3 : 1))

  const isLowered = canLower && lowered
  const target = React.useRef(isLowered)
  const drag = React.useRef<{ pointer: number; startY: number; from: number; moved: boolean; onHandle: boolean } | null>(null)
  const pointerEndedAt = React.useRef(-Infinity)

  // How far down the panel goes: until only the header is left above the screen's edge
  const measure = React.useCallback(() => {
    const panel = panelRef.current!
    const screen = panel.offsetParent as HTMLElement
    const style = getComputedStyle(panel)
    const peek = bodyRef.current!.offsetTop + parseFloat(style.paddingBottom)
    travel.set(Math.max(screen.clientHeight - panel.offsetTop - peek, 0))
    return { max: travel.get(), stacked: style.position !== "absolute" }
  }, [travel])

  const uncover = React.useCallback(() => {
    const { max, stacked } = measure()
    onUncover(stacked ? max : 0)
  }, [measure, onUncover])

  const settle = React.useCallback(
    (down: boolean, velocity = 0) => {
      target.current = down
      panelRef.current!.scrollTop = 0
      uncover()
      const done = () => {
        if (!target.current && !drag.current) onUncover(0)
      }
      const to = down ? travel.get() : 0
      if (reduceMotion) {
        y.jump(to)
        done()
      } else {
        animate(y, to, { type: "spring", bounce: 0, duration: 0.42, velocity, onComplete: done })
      }
    },
    [onUncover, reduceMotion, travel, uncover, y]
  )

  // Follow changes made elsewhere, such as opening a new route
  React.useEffect(() => {
    if (isLowered !== target.current) settle(isLowered)
  }, [isLowered, settle])

  // Keep the header at the screen's edge when the screen or the contents change size
  React.useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (drag.current) return
      if (!target.current) {
        measure()
        return
      }
      uncover()
      y.jump(travel.get())
    })
    observer.observe(panelRef.current!)
    observer.observe(panelRef.current!.offsetParent!)
    return () => observer.disconnect()
  }, [measure, travel, uncover, y])

  const change = (down: boolean, velocity = 0) => {
    settle(down, velocity)
    if (down !== lowered) onLoweredChange(down)
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.target as Element
    if (!canLower || e.button !== 0 || drag.current) return
    // Settings opens in a portal, whose events still arrive here
    if (!e.currentTarget.contains(el)) return
    const onHandle = el.closest(".panel-handle") !== null
    if (el.closest("button, label, a") && !onHandle) return
    // Capture straight away: a quick flick can leave the handle before the first move arrives
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { pointer: e.pointerId, startY: e.clientY, from: y.get(), moved: false, onHandle }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    if (!d.moved) {
      if (Math.abs(e.clientY - d.startY) < DRAG_THRESHOLD) return
      d.moved = true
      d.from = y.get()
      y.stop()
      panelRef.current!.scrollTop = 0
      uncover()
    }
    y.set(clamp(d.from + e.clientY - d.startY, travel.get()))
  }

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.pointer) return
    drag.current = null
    pointerEndedAt.current = e.timeStamp
    if (d.moved) {
      const velocity = y.getVelocity()
      change(y.get() + project(velocity) > travel.get() / 2, velocity)
    } else if (e.type === "pointerup" && (d.onHandle || lowered)) {
      // When lowered, the whole header is a target for bringing the panel back
      change(!lowered)
    }
  }

  return (
    <motion.main
      ref={panelRef}
      style={{ y }}
      className={`panel glass squircle text-label ${isLowered ? "is-lowered" : ""}`}
    >
      <div
        className="panel-grip"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <button
          type="button"
          className="panel-handle"
          aria-label={isLowered ? "Show panel" : "Hide panel"}
          aria-controls={bodyId}
          onClick={(e) => {
            // For keyboards and screen readers. Taps were handled when the pointer lifted.
            if (e.timeStamp - pointerEndedAt.current > 500) change(!lowered)
          }}
        />
        {header}
      </div>
      <motion.div ref={bodyRef} id={bodyId} style={{ opacity: bodyOpacity }} inert={isLowered}>
        {children}
      </motion.div>
    </motion.main>
  )
}
