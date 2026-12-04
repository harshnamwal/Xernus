import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "nb-press inline-flex items-center justify-center gap-2 whitespace-nowrap font-bold text-sm transition-all disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[var(--accent)] text-[var(--accent-fg)]",
        secondary: "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--hover)]",
        highlight: "bg-[var(--yellow)] text-[#141413]",
        mint: "bg-[var(--mint)] text-[#141413]",
        ghost: "border-transparent shadow-none hover:bg-[var(--hover)] active:translate-x-0 active:translate-y-0",
        outline: "bg-transparent text-[var(--ink)] hover:bg-[var(--hover)]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-12 px-6 text-base",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
