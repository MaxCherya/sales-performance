import { useEffect } from "react";
import { animate, useMotionValue, useTransform, motion } from "motion/react";

interface Props {
  value: number;
  formatter?: (n: number) => string;
  duration?: number;
  className?: string;
}

export function AnimatedCounter({ value, formatter, duration = 0.7, className }: Props) {
  const motionValue = useMotionValue(value);
  const display = useTransform(motionValue, (latest) =>
    formatter ? formatter(latest) : Math.round(latest).toLocaleString(),
  );

  useEffect(() => {
    const controls = animate(motionValue, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
    });
    return controls.stop;
  }, [value, duration, motionValue]);

  return <motion.span className={className}>{display}</motion.span>;
}
