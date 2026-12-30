import Link from 'next/link';

/** Migas: Inicio / Mujer / Jeans. La última es la página actual, sin link. */
export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  if (!items.length) return null;
  return (
    <nav aria-label="Ubicación">
      <ol className="flex flex-wrap gap-x-2 text-sm text-muted-fg">
        {items.map((it, i) => {
          const ultima = i === items.length - 1;
          return (
            <li key={`${it.label}-${i}`} className="flex gap-x-2">
              {i > 0 && <span aria-hidden="true">/</span>}
              {it.href && !ultima ? (
                <Link href={it.href} className="hover:underline">
                  {it.label}
                </Link>
              ) : (
                <span aria-current={ultima ? 'page' : undefined}>{it.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
