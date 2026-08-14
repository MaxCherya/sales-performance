import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Button vocabulary — private-banking flavour.
//   default    : dark-navy fill with a thin gold rule and gold hover — the
//                "signature block" of every form. Never a full gold fill;
//                gold is a signal, not a surface.
//   primary    : same shape as default. Kept as an alias for clarity when
//                a page has multiple CTAs.
//   outline    : a hairline outline on the navy paper — used for secondary
//                actions inside cards.
//   ghost      : no chrome; hover picks up a subtle warm tint.
//   destructive: burgundy fill (not fire-engine red).
//   gold       : the one screen-per-flow "confirm" button — filled gold
//                with dark navy text. Reserve for irreversible actions.

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-[background,border-color,color,box-shadow] duration-150 disabled:pointer-events-none disabled:opacity-55 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  {
    variants: {
      variant: {
        default:
          "border border-gold-500/25 bg-navy-800/70 text-foreground shadow-[inset_0_1px_0_0_oklch(0.94_0.02_82/0.06)] hover:border-gold-500/55 hover:bg-navy-700/80 hover:text-gold-100 active:bg-navy-800",
        primary:
          "border border-gold-500/25 bg-navy-800/70 text-foreground shadow-[inset_0_1px_0_0_oklch(0.94_0.02_82/0.06)] hover:border-gold-500/55 hover:bg-navy-700/80 hover:text-gold-100 active:bg-navy-800",
        outline:
          "border border-border/70 bg-transparent text-foreground/85 hover:border-gold-500/40 hover:bg-navy-800/60 hover:text-foreground",
        ghost:
          "text-foreground/80 hover:bg-navy-800/60 hover:text-foreground",
        destructive:
          "border border-rose-500/40 bg-rose-700/70 text-rose-50 shadow-[inset_0_1px_0_0_oklch(0.97_0.01_20/0.08)] hover:border-rose-400/60 hover:bg-rose-600/80",
        gold:
          "border border-gold-400 bg-gold-500 text-navy-950 shadow-[inset_0_1px_0_0_oklch(0.98_0.02_82/0.35),0_2px_10px_-4px_oklch(0.78_0.095_82/0.45)] hover:bg-gold-400",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-11 px-6 text-[0.9rem]",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);
Button.displayName = "Button";

export { buttonVariants };
