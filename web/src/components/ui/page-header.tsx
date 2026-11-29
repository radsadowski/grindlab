import { type ReactNode } from "react";
import { cn } from "../../lib/utils";

type PageHeaderProps = {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
};

export function PageHeader({ eyebrow, title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <div className="mb-3 flex items-center gap-2.5">
          <span className="h-px w-6 bg-ember" aria-hidden="true" />
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-ember">{eyebrow}</p>
        </div>
        <h1 className="text-balance font-display text-4xl font-semibold leading-[0.95] tracking-[-0.025em] text-ink sm:text-5xl">
          {title}
        </h1>
        {description ? <p className="mt-3 max-w-2xl text-sm leading-6 text-muted sm:text-base">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
