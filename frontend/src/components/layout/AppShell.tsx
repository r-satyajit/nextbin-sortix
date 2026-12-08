import { useState, type ReactNode } from 'react';
import { HamburgerDrawer } from './HamburgerDrawer';
import { TopBar } from './TopBar';

interface AppShellProps {
  title: string;
  defaultDrawerOpen?: boolean;
  pendingDisputesCount?: number;
  children: ReactNode;
}

export function AppShell({
  title,
  defaultDrawerOpen = true,
  pendingDisputesCount,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(defaultDrawerOpen);

  return (
    <div className="min-h-screen flex flex-col bg-surface-app text-text-primary">
      <TopBar
        title={title}
        isDrawerOpen={drawerOpen}
        onToggleDrawer={() => setDrawerOpen((prev) => !prev)}
      />
      <div className="flex-1 flex min-h-0">
        <HamburgerDrawer
          isOpen={drawerOpen}
          pendingDisputesCount={pendingDisputesCount}
        />
        <main className="flex-1 min-w-0 p-5 md:p-6 flex flex-col gap-4">
          {children}
        </main>
      </div>
    </div>
  );
}
