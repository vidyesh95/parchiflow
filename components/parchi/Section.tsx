import type { ReactNode } from "react";

interface SectionProps {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A titled block separated by a hairline. Panels own the card; sections never nest cards. */
export function Section({ title, aside, children, className = "" }: SectionProps) {
  return (
    <section className={`min-w-0 border-t border-line pt-3 ${className}`}>
      <header className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold tracking-wider text-muted uppercase">{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted">{children}</p>;
}
