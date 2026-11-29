import { type ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "../../lib/utils";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "outline" | "ghost" | "destructive";
  size?: "default" | "sm";
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-[background-color,color,border-color,box-shadow,scale] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas active:scale-[0.96] disabled:pointer-events-none disabled:opacity-45",
        variant === "default" && "bg-volt text-pine shadow-[0_2px_0_#a5c956] hover:bg-[#e3fb9a] hover:shadow-[0_3px_0_#a5c956]",
        variant === "outline" && "border border-line bg-surface text-ink shadow-[0_1px_1px_rgb(22_54_44/0.03)] hover:border-pine/30 hover:bg-white",
        variant === "ghost" && "text-muted hover:bg-pine/6 hover:text-pine",
        variant === "destructive" && "border border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100",
        size === "sm" && "h-10 px-3.5",
        size === "default" && "h-11 px-5",
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";
