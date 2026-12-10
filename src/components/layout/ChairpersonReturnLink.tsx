import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useChairpersonStudent } from '@/context/chairperson-student';
import { useScopedPath } from '@/hooks/use-scoped-path';
import { cn } from '@/lib/utils';
import { t } from '@/i18n';

/** Exit presentation mode without touching the stored account or school scope. */
export function ChairpersonReturnLink({ collapsed = false, mobile = false }: { collapsed?: boolean; mobile?: boolean }) {
  const studentView = useChairpersonStudent();
  const scope = useScopedPath();
  if (!studentView) return null;
  return (
    <Link
      to={scope('/dashboard') as '/dashboard'}
      search={{} as never}
      aria-label={t.dashboard.backToChairperson}
      title={t.dashboard.backToChairperson}
      className={cn(
        'tap flex min-w-0 items-center gap-2 border-b text-sm font-medium transition-colors',
        mobile
          ? 'justify-start border-border px-4 py-2 text-foreground hover:bg-muted'
          : 'mb-3 justify-center border-sidebar-border pb-3 text-sidebar-foreground hover:text-sidebar-accent-foreground',
        !mobile && !collapsed && 'lg:justify-start',
      )}
    >
      <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className={cn('min-w-0 whitespace-normal break-words leading-relaxed', !mobile && (collapsed ? 'sr-only' : 'hidden lg:inline'))}>
        {t.dashboard.backToChairperson}
      </span>
    </Link>
  );
}
