import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bot, CalendarClock, MessageSquareShare, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { ActivityEventType, ActivityLog, TodayStats } from '@/types/automation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DeviceRequiredBanner } from '@/components/layout/DeviceRequiredBanner';
import { TablePagination } from '@/components/layout/TablePagination';

type LogFilter = 'all' | ActivityEventType;

const PAGE_SIZE = 10;

type OverviewPageProps = {
  connected: boolean;
  ownerJid: string | null;
};

export function OverviewPage({ connected, ownerJid }: OverviewPageProps) {
  const [stats, setStats] = useState<TodayStats | null>(null);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(
    async (selectedFilter: LogFilter) => {
      if (!connected) {
        setStats(null);
        setLogs([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [todayData, logData] = await Promise.all([
          api.logs.todayStats(),
          api.logs.list(selectedFilter === 'all' ? undefined : selectedFilter, 200),
        ]);
        setStats(todayData);
        setLogs(logData);
        setPage(1);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to load overview metrics');
      } finally {
        setLoading(false);
      }
    },
    [connected],
  );

  useEffect(() => {
    void loadData(filter);
  }, [filter, connected, ownerJid, loadData]);

  if (!connected) {
    return <DeviceRequiredBanner />;
  }

  const filteredLogs = logs.filter((log) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      log.payload_summary.toLowerCase().includes(q) ||
      (log.recipient ?? '').toLowerCase().includes(q) ||
      log.event_type.toLowerCase().includes(q)
    );
  });

  const pagedLogs = filteredLogs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              AI Replies Today
            </CardTitle>
            <div className="rounded-md bg-primary/10 p-2 text-primary">
              <Bot className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading && !stats ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold">{stats?.ai_replies_today ?? '0'}</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Statuses Posted
            </CardTitle>
            <div className="rounded-md bg-primary/10 p-2 text-primary">
              <CalendarClock className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading && !stats ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold">{stats?.statuses_today ?? '0'}</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Group Shares
            </CardTitle>
            <div className="rounded-md bg-primary/10 p-2 text-primary">
              <MessageSquareShare className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading && !stats ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold">{stats?.group_shares_today ?? '0'}</div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Errors Today
            </CardTitle>
            <div className="rounded-md bg-destructive/10 p-2 text-destructive">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading && !stats ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <div className="text-2xl font-bold">{stats?.errors_today ?? '0'}</div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Activity Logs</CardTitle>
              <CardDescription>
                Real-time audit trail scoped to your currently linked WhatsApp device.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Input
                placeholder="Search logs or recipient..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="sm:w-56"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => void loadData(filter)}
                title="Refresh logs"
              >
                <RefreshCw className={loading ? 'animate-spin' : ''} />
              </Button>
            </div>
          </div>

          <Tabs value={filter} onValueChange={(v) => setFilter(v as LogFilter)}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="ai_reply">AI</TabsTrigger>
              <TabsTrigger value="status_post">Status</TabsTrigger>
              <TabsTrigger value="group_share">Groups</TabsTrigger>
              <TabsTrigger value="error">Errors</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        <CardContent className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead>Summary</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                    {loading ? 'Loading activity logs...' : 'No activity recorded yet.'}
                  </TableCell>
                </TableRow>
              ) : (
                pagedLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {new Date(log.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{log.event_type}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{log.recipient ?? '—'}</TableCell>
                    <TableCell className="max-w-md truncate">{log.payload_summary}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          log.status === 'success'
                            ? 'success'
                            : log.status === 'failed'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {log.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <TablePagination
            page={page}
            pageSize={PAGE_SIZE}
            totalItems={filteredLogs.length}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>
    </div>
  );
}
