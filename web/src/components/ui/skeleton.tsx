import { cn } from "@/lib/utils";

// A slow, warm shimmer — reads more "loading a ledger entry" than
// "processing your video upload".
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-md bg-navy-700/60 [animation-duration:2.2s]",
        className,
      )}
      {...props}
    />
  );
}
