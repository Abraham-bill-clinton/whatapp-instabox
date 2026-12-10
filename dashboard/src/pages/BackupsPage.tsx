import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { BackupEntry } from '@/types/automation';
import { TablePagination } from '@/components/layout/TablePagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const BACKUPS_PAGE_SIZE = 8;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export function BackupsPage() {
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [deletingName, setDeletingName] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<BackupEntry | null>(null);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.backups.list();
      setBackups(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load backups');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const handleCreate = async () => {
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await api.backups.create();
      setNotice(`Backup created: ${created.filename}`);
      setPage(1);
      await loadBackups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create backup');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.backups.restore(restoreTarget.filename);
      const summary = Object.entries(res.restored)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ');
      setNotice(`Restored ${restoreTarget.filename} (${summary})`);
      setRestoreTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore backup');
    } finally {
      setRestoring(false);
    }
  };

  const handleDelete = async (filename: string) => {
    setDeletingName(filename);
    setError(null);
    setNotice(null);
    try {
      await api.backups.remove(filename);
      setNotice(`Deleted backup ${filename}`);
      await loadBackups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete backup');
    } finally {
      setDeletingName(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(backups.length / BACKUPS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedBackups = useMemo(() => {
    const start = (safePage - 1) * BACKUPS_PAGE_SIZE;
    return backups.slice(start, start + BACKUPS_PAGE_SIZE);
  }, [backups, safePage]);

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <DatabaseBackup className="h-4 w-4 text-primary" />
              Database &amp; Workflow Backups
            </CardTitle>
            <CardDescription>
              Automated daily snapshots (14-file retention) covering AI settings, schedules, groups,
              broadcasts, conversation memory, logs, and n8n workflows.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadBackups()}
              disabled={loading}
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => void handleCreate()} disabled={creating}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {creating ? 'Creating...' : 'Create Backup Now'}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full rounded-md" />
              ))}
            </div>
          ) : pagedBackups.length === 0 ? (
            <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
              No backups created yet. Click &ldquo;Create Backup Now&rdquo; to generate your first snapshot.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Snapshot File</TableHead>
                  <TableHead>Created At</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Contents</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedBackups.map((backup) => (
                  <TableRow key={backup.filename}>
                    <TableCell className="font-mono text-xs font-medium">
                      {backup.filename}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDate(backup.created_at)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatBytes(backup.size_bytes)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant="secondary" className="text-[10px]">
                          Schedules: {backup.counts.status_schedules}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          Broadcasts: {backup.counts.group_broadcasts}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          Groups: {backup.counts.whatsapp_groups}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          Memory: {backup.counts.conversation_memory}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          Workflows: {backup.counts.n8n_workflows}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button asChild variant="outline" size="sm">
                          <a href={api.backups.downloadUrl(backup.filename)} download>
                            <Download className="mr-1 h-3.5 w-3.5" />
                            Download
                          </a>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setRestoreTarget(backup)}
                        >
                          <RotateCcw className="mr-1 h-3.5 w-3.5" />
                          Restore
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          disabled={deletingName === backup.filename}
                          onClick={() => void handleDelete(backup.filename)}
                          title="Delete backup"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <TablePagination
            page={safePage}
            pageSize={BACKUPS_PAGE_SIZE}
            totalItems={backups.length}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>

      <Dialog open={Boolean(restoreTarget)} onOpenChange={(open) => !open && setRestoreTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restore Backup Snapshot?</DialogTitle>
            <DialogDescription>
              Restoring{' '}
              <span className="font-mono font-medium text-foreground">
                {restoreTarget?.filename}
              </span>{' '}
              will overwrite your current AI settings, status schedules, groups, broadcasts,
              conversation memory, activity logs, and n8n workflows.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setRestoreTarget(null)}
              disabled={restoring}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleConfirmRestore()}
              disabled={restoring}
            >
              {restoring ? 'Restoring...' : 'Confirm Restore'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
