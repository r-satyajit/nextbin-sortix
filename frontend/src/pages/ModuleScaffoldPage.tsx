import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';

interface ModuleScaffoldPageProps {
  title: string;
  routePath: string;
  description: string;
}

export function ModuleScaffoldPage({
  title,
  routePath,
  description,
}: ModuleScaffoldPageProps) {
  const navigate = useNavigate();

  return (
    <AppShell title={title} defaultDrawerOpen={true}>
      <section className="bg-surface-panel border border-border-hairline rounded p-5 flex flex-col gap-3 max-w-2xl">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
          <Badge tone="slate">{routePath}</Badge>
        </div>
        <p className="text-xs text-text-secondary leading-relaxed">{description}</p>
        <div className="pt-2">
          <Button variant="secondary" size="sm" onClick={() => navigate('/')}>
            Go home
          </Button>
        </div>
      </section>
    </AppShell>
  );
}
