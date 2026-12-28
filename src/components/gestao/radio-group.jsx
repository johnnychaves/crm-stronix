import * as React from "react"
import { cn } from "@/lib/utils"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

function RadioGroup({ className, ...props }) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn("grid gap-3", className)}
      {...props}
    />
  )
}

function RadioGroupItem({ className, ...props }) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full border border-input outline-none transition-colors focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary",
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator data-slot="radio-group-indicator" className="size-2 rounded-full bg-primary-foreground" />
    </RadioGroupPrimitive.Item>
  )
}

// Opção sem a bolinha, para quem desenha o próprio item: mantém o foco
// itinerante, as setas que escolhem e o role="radio".
function RadioGroupOption({ className, ...props }) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-option"
      className={cn("outline-none focus-visible:anel-foco disabled:cursor-not-allowed disabled:opacity-50", className)}
      {...props}
    />
  )
}

export { RadioGroup, RadioGroupItem, RadioGroupOption }
