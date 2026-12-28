import type { ReactNode } from 'react';
import {
  Bot,
  CalendarClock,
  ClipboardList,
  DatabaseBackup,
  LayoutDashboard,
  LogOut,
  MessageSquareShare,
  MessageSquareText,
} from 'lucide-react';
import type { AuthUser, NavTab, WhatsappConnectionState } from '@/types/automation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { QrConnectDialog } from '@/components/layout/QrConnectDialog';

type NavItem = {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
};

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'enquiries', label: 'Enquiries & Leads', icon: ClipboardList },
  { id: 'ai', label: 'AI Auto-Reply', icon: Bot },
  { id: 'statuses', label: 'Company Status', icon: CalendarClock },
  { id: 'groups', label: 'Group Sharing', icon: MessageSquareShare },
  { id: 'chats', label: 'Chat History', icon: MessageSquareText },
  { id: 'backups', label: 'Backups', icon: DatabaseBackup },
];

type AppShellProps = {
  user: AuthUser;
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  connection: WhatsappConnectionState;
  onRefreshConnection: () => void;
  onLogout: () => void;
  children: ReactNode;
};

export function AppShell({
  user,
  activeTab,
  onTabChange,
  connection,
  onRefreshConnection,
  onLogout,
  children,
}: AppShellProps) {
  const linkedPhone = connection.ownerJid
    ? connection.ownerJid.replace(/@s\.whatsapp\.net$/, '')
    : null;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      {/* Fixed 100vh Left Sidebar */}
      <aside className="hidden h-screen w-64 shrink-0 flex-col border-r bg-card md:flex">
        <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground shadow-sm">
            XH
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-none">Xylozen Hub</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">Messaging Console</p>
          </div>
        </div>
        <Separator />

        <ScrollArea className="flex-1 px-3 py-4">
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <Button
                  key={item.id}
                  variant={isActive ? 'secondary' : 'ghost'}
                  className={
                    isActive
                      ? 'justify-start gap-2.5 font-semibold text-primary'
                      : 'justify-start gap-2.5 font-medium text-muted-foreground hover:text-foreground'
                  }
                  onClick={() => onTabChange(item.id)}
                >
                  <Icon />
                  {item.label}
                </Button>
              );
            })}
          </nav>
        </ScrollArea>

        <Separator />
        <div className="shrink-0 p-4">
          <div className="flex items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium">{user.email}</p>
              <p className="text-[11px] capitalize text-muted-foreground">{user.role}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={onLogout} title="Sign out">
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b bg-card">
          <div className="flex h-16 w-full items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-1.5 md:hidden">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <Button
                  key={item.id}
                  variant={activeTab === item.id ? 'secondary' : 'ghost'}
                  size="icon"
                  onClick={() => onTabChange(item.id)}
                  title={item.label}
                >
                  <Icon />
                </Button>
              );
            })}
          </div>
          <h1 className="hidden text-base font-semibold tracking-tight md:block">
            {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
          </h1>

          <div className="flex items-center gap-3">
            <Badge
              variant="outline"
              className="gap-2 whitespace-nowrap rounded-full px-3 py-1 font-medium"
            >
              <span
                className={
                  connection.connected
                    ? 'h-2 w-2 rounded-full bg-success'
                    : 'h-2 w-2 rounded-full bg-destructive'
                }
              />
              {connection.connected ? (
                <span>
                  Connected
                  {linkedPhone && (
                    <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                      +{linkedPhone}
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-destructive">Disconnected</span>
              )}
            </Badge>

            <QrConnectDialog
              connected={connection.connected}
              ownerJid={connection.ownerJid}
              profileName={connection.profileName}
              onStatusRefresh={onRefreshConnection}
            />
          </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto bg-muted/30 px-4 py-6 sm:px-8">
          <div className="w-full space-y-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
