import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const variants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border px-3 text-[13px] font-medium disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground hover:bg-forest-600",
        outline: "border-border bg-surface text-foreground hover:bg-slate-100",
        destructive: "border-transparent bg-[var(--status-red-fg)] text-white hover:bg-[var(--status-red-map)]",
        ghost: "border-transparent text-foreground hover:bg-slate-100",
      },
      size: { sm: "h-7", default: "h-8", lg: "h-10", icon: "size-8 px-0" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, asChild = false, ...props }:
  React.ComponentProps<"button"> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component data-slot="button" className={cn(variants({ variant, size }), className)} {...props} />;
}
