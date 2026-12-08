import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// The type steps of design-spec §1.3 (text-step-1 … text-step-7, globals.css)
// are font sizes. Without this, tailwind-merge reads "text-step-3" as a text
// colour and drops it when a colour such as text-primary-foreground follows.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["step-1", "step-2", "step-3", "step-4", "step-5", "step-6", "step-7"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
