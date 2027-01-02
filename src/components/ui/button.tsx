import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control text-sm font-semibold transition-[color,background-color,border-color,transform,box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [&_svg]:pointer-events-none [&_svg]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary px-4 text-primary-foreground hover:bg-primary/90",
        secondary:
          "border border-input bg-secondary px-4 text-secondary-foreground hover:bg-muted",
        destructive: "bg-destructive px-4 text-white hover:bg-destructive/90",
        ghost:
          "px-3 text-muted-foreground hover:bg-muted hover:text-foreground",
        outline:
          "border border-input bg-transparent px-4 text-foreground hover:border-primary/50 hover:bg-primary/10",
      },
      size: {
        default: "h-11",
        // 36px visible, but the transparent ::after extends the hit area to 44px (design-system touch-target rule).
        sm: "relative h-9 min-h-9 rounded-control px-3 text-xs after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
        icon: "size-11 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { buttonVariants };
