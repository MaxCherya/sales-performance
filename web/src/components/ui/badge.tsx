import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Badge vocabulary — tuned for the private-banking palette.
//   default    : neutral navy pill with soft ivory type.
//   secondary  : same but slightly deeper.
//   destructive: burgundy tint.
//   outline    : hairline outline, no fill — for "status" markers.
//   success    : muted sage — "line went up" in the least screaming way.
//   warn       : burnished gold — for warnings, matches the brand rule.
//   gold       : brand pill — used for the "signed" / "verified" affordance.

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium tracking-wide transition-colors focus:outline-none focus:ring-2 focus:ring-gold-500/40 focus:ring-offset-2 focus:ring-offset-background",
  {
    variants: {
      variant: {
        default: "border-border/70 bg-navy-800/70 text-foreground/90",
        secondary:
          "border-border/60 bg-navy-700/60 text-foreground/85",
        destructive:
          "border-rose-500/30 bg-rose-950/60 text-rose-200",
        outline: "border-border/70 text-foreground/85",
        success:
          "border-emerald-500/25 bg-emerald-950/50 text-emerald-200",
        warn: "border-amber-500/30 bg-amber-950/60 text-amber-200",
        gold: "border-gold-500/50 bg-gold-950/60 text-gold-200",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
