import { useCallback, useEffect, useState } from 'react';
import { Copy, Eye, Pencil, Plus, RefreshCw, Send, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type {
  BroadcastMediaType,
  GroupBroadcast,
  GroupBroadcastInput,
  WhatsappGroup,
} from '@/types/automation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { DeviceRequiredBanner } from '@/components/layout/DeviceRequiredBanner';
import { MediaPreview } from '@/components/layout/MediaPreview';
import { TablePagination } from '@/components/layout/TablePagination';
import { TimeSlotsInput } from '@/components/layout/TimeSlotsInput';

const BROADCAST_PAGE_SIZE = 10;
const GROUP_PAGE_SIZE = 8;

const DAY_LABELS: Record<number, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

const LOCAL_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

type BroadcastFormState = {
  title: string;
  media_type: BroadcastMediaType;
  media_url: string;
  message_text: string;
  target_group_jids: string[];
  scheduled_times: string[];
  days_of_week: number[];
  next_run_at: string;
  is_active: boolean;
};

const INITIAL_FORM: BroadcastFormState = {
  title: '',
  media_type: 'text',
  media_url: '',
  message_text: '',
  target_group_jids: [],
  scheduled_times: [],
  days_of_week: [0, 1, 2, 3, 4, 5, 6],
  next_run_at: '',
  is_active: true,
};

type GroupSharingPageProps = {
  connected: boolean;
};

export function GroupSharingPage({ connected }: GroupSharingPageProps) {
  const [groups, setGroups] = useState<WhatsappGroup[]>([]);
  const [broadcasts, setBroadcasts] = useState<GroupBroadcast[]>([]);
  const [broadcastSearch, setBroadcastSearch] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const [broadcastPage, setBroadcastPage] = useState(1);
  const [groupPage, setGroupPage] = useState(1);
  const [syncing, setSyncing] = useState(false);

  const [groupsDrawerOpen, setGroupsDrawerOpen] = useState(false);
  const [formDrawerOpen, setFormDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<BroadcastFormState>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);

  const [viewingBroadcast, setViewingBroadcast] = useState<GroupBroadcast | null>(null);

  const loadAll = useCallback(async () => {
    if (!connected) {
      setGroups([]);
      setBroadcasts([]);
      return;
    }
    try {
      const [groupList, broadcastList] = await Promise.all([
        api.groups.list(),
        api.groups.listBroadcasts(),
      ]);
      setGroups(groupList);
      setBroadcasts(broadcastList);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load groups');
    }
  }, [connected]);

  useEffect(() => {
    void loadAll();
  }, [connected, loadAll]);

  if (!connected) {
    return (
      <DeviceRequiredBanner
        title="Link WhatsApp to Manage Groups"
        description="WhatsApp groups and broadcast schedules are scoped to the currently linked WhatsApp device."
      />
    );
  }

  const handleSyncGroups = async () => {
    setSyncing(true);
    try {
      const res = await api.groups.sync();
      setGroups(res.groups);
      toast.success(`Synced ${res.count} WhatsApp groups`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to sync groups');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleDefaultGroup = async (group: WhatsappGroup, selected: boolean) => {
    try {
      const updated = await api.groups.update(group.id, { is_selected: selected });
      setGroups((prev) => prev.map((g) => (g.id === group.id ? updated : g)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update group selection');
    }
  };

  const openCreateDrawer = () => {
    const defaultSelected = groups.filter((g) => g.is_selected).map((g) => g.jid);
    setEditingId(null);
    setForm({ ...INITIAL_FORM, target_group_jids: defaultSelected });
    setFormDrawerOpen(true);
  };

  const openEditDrawer = (b: GroupBroadcast) => {
    setEditingId(b.id);
    setForm({
      title: b.title,
      media_type: b.media_type ?? 'text',
      media_url: b.media_url ?? '',
      message_text: b.message_text,
      target_group_jids: b.target_group_jids,
      scheduled_times: b.scheduled_times ?? [],
      days_of_week: b.days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
      next_run_at: b.next_run_at ? new Date(b.next_run_at).toISOString().slice(0, 16) : '',
      is_active: b.is_active ?? true,
    });
    setFormDrawerOpen(true);
  };

  const openDuplicateDrawer = (b: GroupBroadcast) => {
    setEditingId(null);
    setForm({
      title: b.title,
      media_type: b.media_type ?? 'text',
      media_url: b.media_url ?? '',
      message_text: b.message_text,
      target_group_jids: b.target_group_jids,
      scheduled_times: b.scheduled_times ?? [],
      days_of_week: b.days_of_week ?? [0, 1, 2, 3, 4, 5, 6],
      next_run_at: '',
      is_active: true,
    });
    setFormDrawerOpen(true);
  };

  const handleToggleFormGroup = (jid: string) => {
    const exists = form.target_group_jids.includes(jid);
    const next = exists
      ? form.target_group_jids.filter((item) => item !== jid)
      : [...form.target_group_jids, jid];
    setForm({ ...form, target_group_jids: next });
  };

  const handleToggleDay = (day: number) => {
    const exists = form.days_of_week.includes(day);
    const next = exists
      ? form.days_of_week.filter((d) => d !== day)
      : [...form.days_of_week, day].sort((a, b) => a - b);
    setForm({ ...form, days_of_week: next });
  };

  const handleSaveBroadcast = async (sendImmediately: boolean) => {
    if (!form.title.trim() || !form.message_text.trim()) {
      toast.error('Title and message/caption are required');
      return;
    }
    if ((form.media_type === 'image' || form.media_type === 'video') && !form.media_url.trim()) {
      toast.error(`Please provide a ${form.media_type} URL`);
      return;
    }
    if (form.target_group_jids.length === 0) {
      toast.error('Select at least one target WhatsApp group');
      return;
    }

    const hasSchedule = Boolean(form.next_run_at) || form.scheduled_times.length > 0;
    const payload: GroupBroadcastInput = {
      title: form.title.trim(),
      message_text: form.message_text.trim(),
      media_type: form.media_type,
      media_url: form.media_type === 'text' ? null : form.media_url.trim(),
      target_group_jids: form.target_group_jids,
      scheduled_times: form.scheduled_times,
      days_of_week: form.days_of_week,
      timezone: LOCAL_TIMEZONE,
      is_active: form.is_active,
      next_run_at: form.next_run_at ? new Date(form.next_run_at).toISOString() : null,
      status: hasSchedule ? 'scheduled' : 'draft',
    };

    setSaving(true);
    try {
      let saved: GroupBroadcast;
      if (editingId !== null) {
        saved = await api.groups.updateBroadcast(editingId, payload);
        toast.success('Group broadcast updated');
      } else {
        saved = await api.groups.createBroadcast(payload);
        toast.success(sendImmediately ? 'Group broadcast created' : 'Group broadcast scheduled');
      }

      if (sendImmediately) {
        await api.groups.sendBroadcastNow(saved.id);
        toast.success(`Triggered send to ${payload.target_group_jids.length} group(s)`);
      }

      setForm(INITIAL_FORM);
      setEditingId(null);
      setFormDrawerOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save broadcast');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBroadcastActive = async (b: GroupBroadcast, nextActive: boolean) => {
    try {
      const updated = await api.groups.updateBroadcast(b.id, { is_active: nextActive });
      setBroadcasts((prev) => prev.map((item) => (item.id === b.id ? updated : item)));
      toast.success(`Broadcast ${nextActive ? 'activated' : 'paused'}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update broadcast');
    }
  };

  const handleSendNow = async (b: GroupBroadcast) => {
    try {
      await api.groups.sendBroadcastNow(b.id);
      toast.success(`Broadcast triggered to ${b.target_group_jids.length} group(s)`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to trigger broadcast');
    }
  };

  const handleDeleteBroadcast = async (id: number) => {
    try {
      await api.groups.deleteBroadcast(id);
      setBroadcasts((prev) => prev.filter((b) => b.id !== id));
      if (viewingBroadcast?.id === id) setViewingBroadcast(null);
      toast.success('Broadcast deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete broadcast');
    }
  };

  const filteredBroadcasts = broadcasts.filter(
    (b) =>
      b.title.toLowerCase().includes(broadcastSearch.toLowerCase()) ||
      b.message_text.toLowerCase().includes(broadcastSearch.toLowerCase()),
  );

  const filteredGroups = groups.filter((g) =>
    g.name.toLowerCase().includes(groupSearch.toLowerCase()),
  );

  const pagedBroadcasts = filteredBroadcasts.slice(
    (broadcastPage - 1) * BROADCAST_PAGE_SIZE,
    broadcastPage * BROADCAST_PAGE_SIZE,
  );
  const pagedGroups = filteredGroups.slice(
    (groupPage - 1) * GROUP_PAGE_SIZE,
    groupPage * GROUP_PAGE_SIZE,
  );

  const groupNameMap = new Map(groups.map((g) => [g.jid, g.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          placeholder="Search group broadcasts..."
          value={broadcastSearch}
          onChange={(e) => {
            setBroadcastSearch(e.target.value);
            setBroadcastPage(1);
          }}
          className="sm:w-72"
        />

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setGroupsDrawerOpen(true)}>
            <Users />
            Sync / Manage Groups ({groups.length})
          </Button>
          <Button onClick={openCreateDrawer}>
            <Plus />
            New Group Broadcast
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Group Information Broadcasts</CardTitle>
          <CardDescription>
            Schedule multiple daily time slots, send text/image/video, or duplicate and trigger manually.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Active</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Schedule / Slots</TableHead>
                <TableHead>Groups</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedBroadcasts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                    No group broadcasts yet. Click "New Group Broadcast" to create one.
                  </TableCell>
                </TableRow>
              ) : (
                pagedBroadcasts.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell>
                      <Switch
                        checked={b.is_active ?? true}
                        onCheckedChange={(checked) => void handleToggleBroadcastActive(b, checked)}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{b.title}</div>
                      <div className="max-w-xs truncate text-xs text-muted-foreground">
                        {b.message_text}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{b.media_type ?? 'text'}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {b.scheduled_times && b.scheduled_times.length > 0 ? (
                          b.scheduled_times.map((t) => (
                            <Badge key={t} variant="secondary" className="font-mono text-xs">
                              {t}
                            </Badge>
                          ))
                        ) : b.next_run_at ? (
                          <span className="text-xs text-muted-foreground">
                            {new Date(b.next_run_at).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Manual only</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{b.target_group_jids.length}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          b.status === 'sent'
                            ? 'success'
                            : b.status === 'failed'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {b.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="outline" size="sm" onClick={() => void handleSendNow(b)}>
                          <Send />
                          Send Now
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setViewingBroadcast(b)}
                          title="View broadcast"
                        >
                          <Eye />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditDrawer(b)}
                          title="Edit broadcast"
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openDuplicateDrawer(b)}
                          title="Duplicate broadcast"
                        >
                          <Copy />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => void handleDeleteBroadcast(b.id)}
                          title="Delete broadcast"
                        >
                          <Trash2 className="text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          <TablePagination
            page={broadcastPage}
            pageSize={BROADCAST_PAGE_SIZE}
            totalItems={filteredBroadcasts.length}
            onPageChange={setBroadcastPage}
          />
        </CardContent>
      </Card>

      {/* Sync / Manage Groups Drawer */}
      <Sheet open={groupsDrawerOpen} onOpenChange={setGroupsDrawerOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Synced WhatsApp Groups</SheetTitle>
            <SheetDescription>
              Sync joined groups from your linked WhatsApp device and pick defaults.
            </SheetDescription>
          </SheetHeader>

          <div className="flex gap-2">
            <Input
              placeholder="Search groups..."
              value={groupSearch}
              onChange={(e) => {
                setGroupSearch(e.target.value);
                setGroupPage(1);
              }}
            />
            <Button
              variant="outline"
              onClick={() => void handleSyncGroups()}
              disabled={syncing}
            >
              <RefreshCw className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync'}
            </Button>
          </div>

          <ScrollArea className="flex-1 rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Default</TableHead>
                  <TableHead>Group Name</TableHead>
                  <TableHead>Members</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedGroups.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="h-24 text-center text-muted-foreground">
                      No groups synced yet. Click Sync.
                    </TableCell>
                  </TableRow>
                ) : (
                  pagedGroups.map((group) => (
                    <TableRow key={group.id}>
                      <TableCell>
                        <Switch
                          checked={group.is_selected}
                          onCheckedChange={(checked) =>
                            void handleToggleDefaultGroup(group, checked)
                          }
                        />
                      </TableCell>
                      <TableCell className="font-medium">{group.name}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {group.participant_count}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </ScrollArea>

          <TablePagination
            page={groupPage}
            pageSize={GROUP_PAGE_SIZE}
            totalItems={filteredGroups.length}
            onPageChange={setGroupPage}
          />

          <SheetFooter>
            <Button variant="outline" onClick={() => setGroupsDrawerOpen(false)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Create / Edit Group Broadcast Drawer */}
      <Sheet open={formDrawerOpen} onOpenChange={setFormDrawerOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              {editingId !== null ? 'Edit Group Broadcast' : 'New Group Broadcast'}
            </SheetTitle>
            <SheetDescription>
              Compose text, image, or video with multiple daily slots or instant delivery.
            </SheetDescription>
          </SheetHeader>

          <ScrollArea className="flex-1 pr-3">
            <div className="space-y-4 py-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="broadcast-title">Announcement Title</Label>
                  <Input
                    id="broadcast-title"
                    placeholder="e.g. Daily Dispatch Update"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Message Type</Label>
                  <Select
                    value={form.media_type}
                    onValueChange={(v) => setForm({ ...form, media_type: v as BroadcastMediaType })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Text Only</SelectItem>
                      <SelectItem value="image">Image + Caption</SelectItem>
                      <SelectItem value="video">Video + Caption</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {(form.media_type === 'image' || form.media_type === 'video') && (
                <div className="space-y-2">
                  <Label htmlFor="broadcast-media">
                    {form.media_type === 'video' ? 'Video URL (MP4)' : 'Image URL'}
                  </Label>
                  <Input
                    id="broadcast-media"
                    placeholder={
                      form.media_type === 'video'
                        ? 'https://example.com/announcement.mp4'
                        : 'https://example.com/flyer.png'
                    }
                    value={form.media_url}
                    onChange={(e) => setForm({ ...form, media_url: e.target.value })}
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="broadcast-message">
                  {form.media_type === 'text' ? 'Message Content' : 'Caption'}
                </Label>
                <Textarea
                  id="broadcast-message"
                  rows={3}
                  placeholder="Share company updates, announcements, or process notices..."
                  value={form.message_text}
                  onChange={(e) => setForm({ ...form, message_text: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Live Group Message Preview</Label>
                <MediaPreview
                  contentType={form.media_type}
                  messageText={form.message_text}
                  mediaUrl={form.media_url.trim() || null}
                  variant="chat"
                />
              </div>

              <Separator />

              <div className="space-y-2">
                <Label>Target Groups ({form.target_group_jids.length} selected)</Label>
                <ScrollArea className="h-36 rounded-md border p-2">
                  {groups.length === 0 ? (
                    <p className="p-2 text-xs text-muted-foreground">
                      No groups synced yet. Close and click "Sync / Manage Groups".
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {groups.map((g) => (
                        <div key={g.id} className="flex items-center justify-between px-1">
                          <span className="truncate text-sm">{g.name}</span>
                          <Switch
                            checked={form.target_group_jids.includes(g.jid)}
                            onCheckedChange={() => handleToggleFormGroup(g.jid)}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>

              <TimeSlotsInput
                label="Recurring Daily Time Slots (optional)"
                times={form.scheduled_times}
                onChange={(nextTimes) => setForm({ ...form, scheduled_times: nextTimes })}
              />

              {form.scheduled_times.length > 0 && (
                <div className="space-y-2">
                  <Label>Recurring Days</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(DAY_LABELS).map(([numStr, label]) => {
                      const dayNum = Number(numStr);
                      const selected = form.days_of_week.includes(dayNum);
                      return (
                        <Button
                          key={dayNum}
                          type="button"
                          size="sm"
                          variant={selected ? 'default' : 'outline'}
                          onClick={() => handleToggleDay(dayNum)}
                        >
                          {label}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="broadcast-schedule">One-Off Schedule Date/Time (optional)</Label>
                <Input
                  id="broadcast-schedule"
                  type="datetime-local"
                  value={form.next_run_at}
                  onChange={(e) => setForm({ ...form, next_run_at: e.target.value })}
                />
              </div>
            </div>
          </ScrollArea>

          <SheetFooter>
            <Button variant="outline" onClick={() => setFormDrawerOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="secondary"
              onClick={() => void handleSaveBroadcast(false)}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Schedule'}
            </Button>
            <Button onClick={() => void handleSaveBroadcast(true)} disabled={saving}>
              <Send />
              {saving ? 'Sending...' : 'Save & Send Now'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* View Broadcast Drawer */}
      <Sheet
        open={viewingBroadcast !== null}
        onOpenChange={(open) => !open && setViewingBroadcast(null)}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{viewingBroadcast?.title ?? 'Group Broadcast'}</SheetTitle>
            <SheetDescription>
              {viewingBroadcast
                ? `Status: ${viewingBroadcast.status} • ${viewingBroadcast.target_group_jids.length} group(s)`
                : ''}
            </SheetDescription>
          </SheetHeader>

          {viewingBroadcast && (
            <div className="space-y-4 py-2">
              <MediaPreview
                contentType={viewingBroadcast.media_type ?? 'text'}
                messageText={viewingBroadcast.message_text}
                mediaUrl={viewingBroadcast.media_url}
                variant="chat"
              />

              <Separator />

              <div className="space-y-2">
                <Label>Target Groups ({viewingBroadcast.target_group_jids.length})</Label>
                <ScrollArea className="h-32 rounded-md border p-2">
                  <div className="flex flex-wrap gap-1.5">
                    {viewingBroadcast.target_group_jids.map((jid) => (
                      <Badge key={jid} variant="secondary">
                        {groupNameMap.get(jid) ?? jid}
                      </Badge>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            </div>
          )}

          <SheetFooter>
            {viewingBroadcast && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    const target = viewingBroadcast;
                    setViewingBroadcast(null);
                    openEditDrawer(target);
                  }}
                >
                  <Pencil />
                  Edit
                </Button>
                <Button onClick={() => void handleSendNow(viewingBroadcast)}>
                  <Send />
                  Send Now
                </Button>
              </>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
