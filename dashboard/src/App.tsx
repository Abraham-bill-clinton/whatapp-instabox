import { useCallback, useEffect, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { api } from '@/lib/api';
import type { AuthUser, NavTab, WhatsappConnectionState } from '@/types/automation';
import { AppShell } from '@/components/layout/AppShell';
import { OverviewPage } from '@/pages/OverviewPage';
import { AiAutoReplyPage } from '@/pages/AiAutoReplyPage';
import { LeadsPage } from '@/pages/LeadsPage';
import { CompanyStatusPage } from '@/pages/CompanyStatusPage';
import { GroupSharingPage } from '@/pages/GroupSharingPage';
import { ChatHistoryPage } from '@/pages/ChatHistoryPage';
import { BackupsPage } from '@/pages/BackupsPage';
import { LoginPage } from '@/pages/LoginPage';
import { Skeleton } from '@/components/ui/skeleton';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [connection, setConnection] = useState<WhatsappConnectionState>({
    connected: false,
    state: 'checking',
    ownerJid: null,
    profileName: null,
  });

  const refreshConnection = useCallback(async () => {
    try {
      const status = await api.whatsapp.getStatus();
      setConnection(status);
    } catch {
      setConnection({
        connected: false,
        state: 'unreachable',
        ownerJid: null,
        profileName: null,
      });
    }
  }, []);

  useEffect(() => {
    api.auth
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecking(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    void refreshConnection();

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshConnection();
      }
    }, 10_000);

    const handleFocus = () => {
      void refreshConnection();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, refreshConnection]);

  const handleLogout = async () => {
    try {
      await api.auth.logout();
      setUser(null);
      toast.success('Signed out');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to sign out');
    }
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Skeleton className="h-64 w-full max-w-md rounded-xl" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginPage onLoginSuccess={setUser} />
        <Toaster position="top-right" richColors />
      </>
    );
  }

  return (
    <>
      <AppShell
        user={user}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        connection={connection}
        onRefreshConnection={() => void refreshConnection()}
        onLogout={() => void handleLogout()}
      >
        {activeTab === 'overview' && (
          <OverviewPage connected={connection.connected} ownerJid={connection.ownerJid} />
        )}
        {activeTab === 'enquiries' && <LeadsPage />}
        {activeTab === 'ai' && <AiAutoReplyPage />}
        {activeTab === 'statuses' && <CompanyStatusPage connected={connection.connected} />}
        {activeTab === 'groups' && <GroupSharingPage connected={connection.connected} />}
        {activeTab === 'chats' && <ChatHistoryPage connected={connection.connected} />}
        {activeTab === 'backups' && <BackupsPage />}
      </AppShell>
      <Toaster position="top-right" richColors />
    </>
  );
}

export default App;
