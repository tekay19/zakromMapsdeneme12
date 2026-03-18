import Link from "next/link";
import { ChevronRight } from "lucide-react";

type MarketingBreadcrumbsProps = {
  items: Array<{
    label: string;
    href?: string;
  }>;
};

export function MarketingBreadcrumbs({ items }: MarketingBreadcrumbsProps) {
  return (
    <nav aria-label="Breadcrumb" className="mb-8">
      <ol className="flex flex-wrap items-center gap-2 text-sm text-foreground/55">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-2">
              {item.href && !isLast ? (
                <Link href={item.href} className="transition-colors hover:text-foreground">
                  {item.label}
                </Link>
              ) : (
                <span className={isLast ? "text-foreground/90" : ""}>{item.label}</span>
              )}
              {!isLast ? <ChevronRight className="h-4 w-4 text-foreground/30" /> : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
