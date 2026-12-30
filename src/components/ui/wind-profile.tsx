import { WindArrow } from "@/components/ui/wind-arrow"

// Drawing units; the chart stretches to whatever height the layout gives it
const HEIGHT = 100

interface WindProfileProps {
  /** Wind speed and direction (degrees it blows from) at each stop */
  stops: { speed: number; from: number }[]
  active: number
  label: string
}

/** Wind speed at every stop, drawn on the same x positions as the scrubber below it. */
export function WindProfile({ stops, active, label }: WindProfileProps) {
  if (stops.length < 2) return null

  const last = stops.length - 1
  const ceiling = Math.max(...stops.map((s) => s.speed), 1) * 1.15
  const x = (i: number) => (i / last) * 100
  const y = (speed: number) => HEIGHT - (speed / ceiling) * HEIGHT

  // Horizontal control points keep the curve from overshooting real values
  const line = stops
    .map((s, i) => {
      if (i === 0) return `M0,${y(s.speed)}`
      const mid = (x(i - 1) + x(i)) / 2
      return `C${mid},${y(stops[i - 1].speed)} ${mid},${y(s.speed)} ${x(i)},${y(s.speed)}`
    })
    .join(" ")

  // Long routes show every second or third arrow so they never touch
  const arrowStep = Math.ceil(stops.length / 14)

  return (
    <div role="img" aria-label={label}>
      <div className="relative h-12 short:h-8 roomy:h-[72px]">
        <svg
          className="absolute inset-0 h-full w-full overflow-visible"
          viewBox={`0 0 100 ${HEIGHT}`}
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <path d={`${line} L100,${HEIGHT} L0,${HEIGHT} Z`} fill="var(--fill-3)" />
          <path d={line} stroke="var(--label-2)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <line x1="0" x2="100" y1={HEIGHT} y2={HEIGHT} stroke="var(--separator)" vectorEffect="non-scaling-stroke" />
        </svg>
        <span
          className="absolute bottom-0 w-px -translate-x-1/2 bg-tint"
          style={{ left: `${x(active)}%`, top: `${y(stops[active].speed)}%` }}
        />
        <span
          className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-tint"
          style={{ left: `${x(active)}%`, top: `${y(stops[active].speed)}%` }}
        />
      </div>
      <div className="relative mt-1.5 h-3 roomy:mt-2" aria-hidden="true">
        {stops.map((s, i) =>
          i % arrowStep === 0 ? (
            <span key={i} className="absolute -translate-x-1/2" style={{ left: `${x(i)}%` }}>
              <WindArrow from={s.from} size={12} className={i === active ? "text-label" : "text-label-2"} />
            </span>
          ) : null
        )}
      </div>
    </div>
  )
}
