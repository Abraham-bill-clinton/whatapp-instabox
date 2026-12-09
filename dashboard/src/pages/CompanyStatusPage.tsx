import { useCallback, useEffect, useState } from 'react';
import { Copy, Eye, Pencil, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type {
  PostedStatus,
  StatusContentType,
  StatusSchedule,
  StatusScheduleInput,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { DeviceRequiredBanner } from '@/components/layout/DeviceRequiredBanner';
import { MediaPreview } from '@/components/layout/MediaPreview';
import { TablePagination } from '@/components/layout/TablePagination';
import { TimeSlotsInput } from '@/components/layout/TimeSlotsInput';

const PAGE_SIZE = 10;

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

const INITIAL_FORM: StatusScheduleInput = {
  title: '',
  content_type: 'text',
  message_text: '',
  media_url: null,
  bg_color: '#0F766E',
  scheduled_times: ['09:00'],
  days_of_week: [1, 2, 3, 4, 5],
  timezone: LOCAL_TIMEZONE,
  is_active: true,
};

type CompanyStatusPageProps = {
  connected: boolean;
};

export function CompanyStatusPage({ connected }: CompanyStatusPageProps) {
  const [schedules, setSchedules] = useState<StatusSchedule[]>([]);
  const [postedStatuses, setPostedStatuses] = useState<PostedStatus[]>([]);
  const [loadingPosted, setLoadingPosted] = useState(false);
  const [search, setSearch] = useState('');
  const [schedulesPage, setSchedulesPage] = useState(1);
  const [postedPage, setPostedPage] = useState(1);

  const [formDrawerOpen, setFormDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<StatusScheduleInput>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [viewingSchedule, setViewingSchedule] = useState<StatusSchedule | null>(null);
  const [viewingPosted, setViewingPosted] = useState<PostedStatus | null>(null);
  const [postingId, setPostingId] = useState<number | null>(null);
  const [deletingPostedId, setDeletingPostedId] = useState<string | null>(null);

  const loadSchedules = useCallback(async () => {
    try {
      const data = await api.statuses.list();
      setSchedules(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load status schedules');
    }
  }, []);

  const loadPostedStatuses = useCallback(async () => {
    if (!connected) {
      setPostedStatuses([]);
      return;
    }
    setLoadingPosted(true);
    try {
      const data = await api.statuses.listPosted();
      setPostedStatuses(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load posted WhatsApp statuses');
    } finally {
      setLoadingPosted(false);
    }
  }, [connected]);

  useEffect(() => {
    void loadSchedules();
    void loadPostedStatuses();
  }, [loadSchedules, loadPostedStatuses]);

  const openCreateDrawer = () => {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setFormDrawerOpen(true);
  };

  const openEditDrawer = (item: StatusSchedule) => {
    setEditingId(item.id);
    const times =
      item.scheduled_times && item.scheduled_times.length > 0
        ? item.scheduled_times
        : [item.scheduled_time.slice(0, 5)];
    setForm({
      title: item.title,
      content_type: item.content_type,
      message_text: item.message_text,
      media_url: item.media_url,
      bg_color: item.bg_color,
      scheduled_times: times,
      days_of_week: item.days_of_week,
      timezone: item.timezone || LOCAL_TIMEZONE,
      is_active: item.is_active,
    });
    setFormDrawerOpen(true);
  };

  const openDuplicateDrawer = (item: StatusSchedule) => {
    setEditingId(null);
    const times =
      item.scheduled_times && item.scheduled_times.length > 0
        ? item.scheduled_times
        : [item.scheduled_time.slice(0, 5)];
    setForm({
      title: item.title,
      content_type: item.content_type,
      message_text: item.message_text,
      media_url: item.media_url,
      bg_color: item.bg_color,
      scheduled_times: times,
      days_of_week: item.days_of_week,
      timezone: item.timezone || LOCAL_TIMEZONE,
      is_active: true,
    });
    setFormDrawerOpen(true);
  };

  const handleToggleDay = (day: number) => {
    const exists = form.days_of_week.includes(day);
    const nextDays = exists
      ? form.days_of_week.filter((d) => d !== day)
      : [...form.days_of_week, day].sort((a, b) => a - b);
    setForm({ ...form, days_of_week: nextDays });
  };

  const handleSaveSchedule = async () => {
    if (!form.title.trim() || !form.message_text.trim()) {
      toast.error('Title and status message are required');
      return;
    }
    if (form.scheduled_times.length === 0) {
      toast.error('Add at least one scheduled time slot');
      return;
    }
    if ((form.content_type === 'image' || form.content_type === 'video') && !form.media_url?.trim()) {
      toast.error(`Please provide a ${form.content_type} URL`);
      return;
    }

    setSubmitting(true);
    try {
      if (editingId !== null) {
        await api.statuses.update(editingId, form);
        toast.success('Status schedule updated');
      } else {
        await api.statuses.create(form);
        toast.success('Status schedule created');
      }
      setForm(INITIAL_FORM);
      setEditingId(null);
      setFormDrawerOpen(false);
      await loadSchedules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save schedule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: StatusSchedule, nextActive: boolean) => {
    try {
      await api.statuses.update(item.id, { is_active: nextActive });
      setSchedules((prev) =>
        prev.map((s) => (s.id === item.id ? { ...s, is_active: nextActive } : s)),
      );
      toast.success(`Schedule ${nextActive ? 'activated' : 'paused'}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update schedule');
    }
  };

  const handlePostNow = async (id: number) => {
    setPostingId(id);
    try {
      await api.statuses.postNow(id);
      toast.success('WhatsApp Status posted');
      await Promise.all([loadSchedules(), loadPostedStatuses()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to post status');
    } finally {
      setPostingId(null);
    }
  };

  const handleDeleteSchedule = async (id: number) => {
    try {
      await api.statuses.remove(id);
      setSchedules((prev) => prev.filter((s) => s.id !== id));
      if (viewingSchedule?.id === id) setViewingSchedule(null);
      toast.success('Schedule deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete schedule');
    }
  };

  const handleDeletePosted = async (waMessageId: string) => {
    setDeletingPostedId(waMessageId);
    try {
      const res = await api.statuses.deletePosted(waMessageId);
      setPostedStatuses((prev) => prev.filter((p) => p.wa_message_id !== waMessageId));
      if (viewingPosted?.wa_message_id === waMessageId) {
        setViewingPosted(null);
      }
      if (res.warning) {
        toast.warning(`Removed from dashboard (${res.warning})`);
      } else {
        toast.success('Posted status deleted from WhatsApp');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete posted status');
    } finally {
      setDeletingPostedId(null);
    }
  };

  const filteredSchedules = schedules.filter(
    (s) =>
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.message_text.toLowerCase().includes(search.toLowerCase()),
  );

  const pagedSchedules = filteredSchedules.slice(
    (schedulesPage - 1) * PAGE_SIZE,
    schedulesPage * PAGE_SIZE,
  );
  const pagedPosted = postedStatuses.slice(
    (postedPage - 1) * PAGE_SIZE,
    postedPage * PAGE_SIZE,
  );

  return (
    <div className="space-y-6">
      <Tabs defaultValue="schedules" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="schedules">Schedules ({schedules.length})</TabsTrigger>
            <TabsTrigger value="posted">Posted Statuses ({postedStatuses.length})</TabsTrigger>
          </TabsList>

          <Button onClick={openCreateDrawer}>
            <Plus />
            Add Status Schedule
          </Button>
        </div>

        <TabsContent value="schedules">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Company Time-Based Statuses</CardTitle>
                <CardDescription>
                  Schedule multiple time slots per day or duplicate entries with full control.
                </CardDescription>
              </div>
              <Input
                placeholder="Search schedules..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSchedulesPage(1);
                }}
                className="sm:w-64"
              />
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Active</TableHead>
                    <TableHead>Process Title</TableHead>
                    <TableHead>Time Slots</TableHead>
                    <TableHead>Days</TableHead>
                    <TableHead>Last Posted</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedSchedules.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                        No status schedules found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    pagedSchedules.map((item) => {
                      const times =
                        item.scheduled_times && item.scheduled_times.length > 0
                          ? item.scheduled_times
                          : [item.scheduled_time.slice(0, 5)];
                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <Switch
                              checked={item.is_active}
                              onCheckedChange={(checked) => void handleToggleActive(item, checked)}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{item.title}</div>
                            <div className="max-w-xs truncate text-xs text-muted-foreground">
                              {item.message_text}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {times.map((t) => (
                                <Badge key={t} variant="secondary" className="font-mono text-xs">
                                  {t}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {item.days_of_week.map((d) => (
                                <Badge key={d} variant="outline" className="text-xs">
                                  {DAY_LABELS[d] ?? d}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {item.last_posted_at
                              ? new Date(item.last_posted_at).toLocaleString()
                              : 'Never'}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={postingId === item.id}
                                onClick={() => void handlePostNow(item.id)}
                              >
                                <Send />
                                {postingId === item.id ? 'Posting...' : 'Post Now'}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setViewingSchedule(item)}
                                title="View details"
                              >
                                <Eye />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditDrawer(item)}
                                title="Edit schedule"
                              >
                                <Pencil />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openDuplicateDrawer(item)}
                                title="Duplicate schedule"
                              >
                                <Copy />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => void handleDeleteSchedule(item.id)}
                                title="Delete schedule"
                              >
                                <Trash2 className="text-destructive" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>

              <TablePagination
                page={schedulesPage}
                pageSize={PAGE_SIZE}
                totalItems={filteredSchedules.length}
                onPageChange={setSchedulesPage}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="posted">
          {!connected ? (
            <DeviceRequiredBanner
              title="Link WhatsApp to View Posted Statuses"
              description="Posted WhatsApp statuses are scoped to the currently linked WhatsApp device."
            />
          ) : (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Posted WhatsApp Statuses</CardTitle>
                  <CardDescription>
                    View statuses posted from this account or delete a live status from WhatsApp.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadPostedStatuses()}
                  disabled={loadingPosted}
                >
                  <RefreshCw className={loadingPosted ? 'animate-spin' : ''} />
                  Refresh
                </Button>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Status Content</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Posted At</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedPosted.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                          {loadingPosted
                            ? 'Loading posted statuses...'
                            : 'No posted WhatsApp statuses found.'}
                        </TableCell>
                      </TableRow>
                    ) : (
                      pagedPosted.map((item) => (
                        <TableRow key={item.wa_message_id}>
                          <TableCell>
                            <div className="max-w-md truncate font-medium">
                              {item.content_text || '(Media status)'}
                            </div>
                            <div className="font-mono text-xs text-muted-foreground">
                              ID: {item.wa_message_id}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              {item.message_type === 'videoMessage'
                                ? 'Video'
                                : item.message_type === 'imageMessage'
                                  ? 'Image'
                                  : 'Text'}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {new Date(item.posted_at).toLocaleString()}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setViewingPosted(item)}
                              >
                                <Eye />
                                View
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                disabled={deletingPostedId === item.wa_message_id}
                                onClick={() => void handleDeletePosted(item.wa_message_id)}
                                title="Delete status from WhatsApp"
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
                  page={postedPage}
                  pageSize={PAGE_SIZE}
                  totalItems={postedStatuses.length}
                  onPageChange={setPostedPage}
                />
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Create / Edit Schedule Drawer */}
      <Sheet open={formDrawerOpen} onOpenChange={setFormDrawerOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              {editingId !== null ? 'Edit Company Status Schedule' : 'New Company Status Schedule'}
            </SheetTitle>
            <SheetDescription>
              Add one or more daily time slots ({form.timezone}) and preview how it will look.
            </SheetDescription>
          </SheetHeader>

          <ScrollArea className="flex-1 pr-3">
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label htmlFor="status-title">Process Title</Label>
                <Input
                  id="status-title"
                  placeholder="e.g. Morning Operations Open"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Content Type</Label>
                  <Select
                    value={form.content_type}
                    onValueChange={(v) => setForm({ ...form, content_type: v as StatusContentType })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Text Status</SelectItem>
                      <SelectItem value="image">Image + Caption</SelectItem>
                      <SelectItem value="video">Video + Caption</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="status-bg">Background Color</Label>
                  <Input
                    id="status-bg"
                    type="color"
                    value={form.bg_color}
                    onChange={(e) => setForm({ ...form, bg_color: e.target.value })}
                  />
                </div>
              </div>

              {(form.content_type === 'image' || form.content_type === 'video') && (
                <div className="space-y-2">
                  <Label htmlFor="status-media">
                    {form.content_type === 'video' ? 'Video URL (MP4)' : 'Image URL'}
                  </Label>
                  <Input
                    id="status-media"
                    placeholder={
                      form.content_type === 'video'
                        ? 'https://example.com/promo.mp4'
                        : 'https://example.com/banner.png'
                    }
                    value={form.media_url ?? ''}
                    onChange={(e) => setForm({ ...form, media_url: e.target.value || null })}
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="status-message">Status Message / Caption</Label>
                <Textarea
                  id="status-message"
                  rows={3}
                  placeholder="Good morning! Our operations desk is now open..."
                  value={form.message_text}
                  onChange={(e) => setForm({ ...form, message_text: e.target.value })}
                />
              </div>

              <TimeSlotsInput
                label="Daily Time Slots (runs at every slot)"
                times={form.scheduled_times}
                onChange={(nextTimes) => setForm({ ...form, scheduled_times: nextTimes })}
              />

              <div className="space-y-2">
                <Label>Days of Week</Label>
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

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Live Status Preview</Label>
                <MediaPreview
                  contentType={form.content_type}
                  messageText={form.message_text}
                  mediaUrl={form.media_url}
                  bgColor={form.bg_color}
                  variant="status"
                />
              </div>
            </div>
          </ScrollArea>

          <SheetFooter>
            <Button variant="outline" onClick={() => setFormDrawerOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleSaveSchedule()} disabled={submitting}>
              {submitting ? 'Saving...' : editingId !== null ? 'Save Changes' : 'Create Schedule'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* View Schedule Drawer */}
      <Sheet
        open={viewingSchedule !== null}
        onOpenChange={(open) => !open && setViewingSchedule(null)}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{viewingSchedule?.title ?? 'Status Schedule'}</SheetTitle>
            <SheetDescription>
              {viewingSchedule ? `Timezone: ${viewingSchedule.timezone}` : ''}
            </SheetDescription>
          </SheetHeader>

          {viewingSchedule && (
            <div className="space-y-4 py-2">
              <MediaPreview
                contentType={viewingSchedule.content_type}
                messageText={viewingSchedule.message_text}
                mediaUrl={viewingSchedule.media_url}
                bgColor={viewingSchedule.bg_color}
                variant="status"
              />

              <Separator />

              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <Badge variant={viewingSchedule.is_active ? 'success' : 'secondary'}>
                    {viewingSchedule.is_active ? 'Active' : 'Paused'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Time Slots</span>
                  <div className="flex flex-wrap gap-1">
                    {(viewingSchedule.scheduled_times?.length
                      ? viewingSchedule.scheduled_times
                      : [viewingSchedule.scheduled_time.slice(0, 5)]
                    ).map((t) => (
                      <Badge key={t} variant="secondary" className="font-mono text-xs">
                        {t}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Last Posted</span>
                  <span className="text-xs text-muted-foreground">
                    {viewingSchedule.last_posted_at
                      ? new Date(viewingSchedule.last_posted_at).toLocaleString()
                      : 'Never'}
                  </span>
                </div>
              </div>
            </div>
          )}

          <SheetFooter>
            {viewingSchedule && (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    const target = viewingSchedule;
                    setViewingSchedule(null);
                    openEditDrawer(target);
                  }}
                >
                  <Pencil />
                  Edit
                </Button>
                <Button
                  onClick={() => void handlePostNow(viewingSchedule.id)}
                  disabled={postingId === viewingSchedule.id}
                >
                  <Send />
                  {postingId === viewingSchedule.id ? 'Posting...' : 'Post Now'}
                </Button>
              </>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* View Posted WhatsApp Status Drawer */}
      <Sheet open={viewingPosted !== null} onOpenChange={(open) => !open && setViewingPosted(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Posted WhatsApp Status</SheetTitle>
            <SheetDescription>
              {viewingPosted
                ? `Posted on ${new Date(viewingPosted.posted_at).toLocaleString()}`
                : ''}
            </SheetDescription>
          </SheetHeader>

          {viewingPosted && (
            <div className="space-y-4 py-2">
              <MediaPreview
                contentType={
                  viewingPosted.message_type === 'videoMessage'
                    ? 'video'
                    : viewingPosted.message_type === 'imageMessage'
                      ? 'image'
                      : 'text'
                }
                messageText={viewingPosted.content_text}
                mediaUrl={viewingPosted.media_url}
                variant="status"
              />

              <Separator />

              <p className="text-xs text-muted-foreground">
                Viewer counts and viewer lists are tracked directly in WhatsApp → Updates → My status.
              </p>
            </div>
          )}

          <SheetFooter>
            {viewingPosted && (
              <Button
                variant="destructive"
                disabled={deletingPostedId === viewingPosted.wa_message_id}
                onClick={() => void handleDeletePosted(viewingPosted.wa_message_id)}
              >
                <Trash2 />
                {deletingPostedId === viewingPosted.wa_message_id
                  ? 'Deleting...'
                  : 'Delete from WhatsApp'}
              </Button>
            )}
            <Button variant="outline" onClick={() => setViewingPosted(null)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
