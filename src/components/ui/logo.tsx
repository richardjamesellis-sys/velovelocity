/** Wind V: the app's wind arrow pointing down, which makes a V. Same shape as public/favicon.svg. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="4 2 16 20.5" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 22 4 2.5 12 7 20 2.5Z" />
    </svg>
  )
}
