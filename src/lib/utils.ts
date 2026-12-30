import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Apple's momentum projection (from "Designing Fluid Interfaces"):
// how far a flick at this velocity would travel before coming to rest.
export function project(velocityPx: number, decelerationRate = 0.99) {
  return ((velocityPx / 1000) * decelerationRate) / (1 - decelerationRate)
}
