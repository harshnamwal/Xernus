import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-[4px] border-2 border-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider",
  {
    variants: {
      variant: {
        default: "bg-[var(--surface)] text-[var(--ink)]",
        likely: "bg-[var(--likely-bg)] text-[var(--likely-fg)]",
        possible: "bg-[var(--possible-bg)] text-[var(--possible-fg)]",
        reach: "bg-[var(--reach-bg)] text-[var(--reach-fg)]",
        iit: "bg-[var(--blue)] text-[#141413]",
        nit: "bg-[var(--mint)] text-[#141413]",
        iiit: "bg-[var(--lavender)] text-[#141413]",
        gfti: "bg-[var(--coral)] text-[#141413]",
        yellow: "bg-[var(--yellow)] text-[#141413]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
