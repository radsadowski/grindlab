import { type TextareaHTMLAttributes, forwardRef } from "react";
import { cn } from "../../lib/utils";

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-[88px] w-full rounded-xl border border-line bg-white/75 px-3.5 py-3 text-sm leading-6 text-ink shadow-[0_1px_1px_rgb(22_54_44/0.03)] outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-subtle focus-visible:border-pine/45 focus-visible:ring-3 focus-visible:ring-pine/10 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";
