import { type InputHTMLAttributes, forwardRef } from "react";
import { cn } from "../../lib/utils";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "flex h-11 w-full rounded-xl border border-line bg-white/75 px-3.5 py-2 text-sm font-medium text-ink shadow-[0_1px_1px_rgb(22_54_44/0.03)] outline-none transition-[border-color,box-shadow] duration-150 placeholder:font-normal placeholder:text-subtle focus-visible:border-pine/45 focus-visible:ring-3 focus-visible:ring-pine/10 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";
