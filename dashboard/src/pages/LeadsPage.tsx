import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Eye,
  FileText,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type {
  EnquiryLead,
  EnquiryMode,
  EnquirySettings,
  EnquiryTemplate,
  PersonalCallbackItem,
} from '@/types/automation';
import { TablePagination } from '@/components/layout/TablePagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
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

const PAGE_SIZE = 10;

const LEAD_STATUS_OPTIONS = [
  'New',
  'Incomplete',
  'Completed – Review',
  'Contacted',
  'Quoted',
  'Converted',
  'Closed',
];

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function LeadsPage() {
  const [leads, setLeads] = useState<EnquiryLead[]>([]);
  const [queue, setQueue] = useState<PersonalCallbackItem[]>([]);
  const [templates, setTemplates] = useState<EnquiryTemplate[]>([]);
  const [settings, setSettings] = useState<EnquirySettings | null>(null);
  const [loading, setLoading] = useState(true);

  const [leadSearch, setLeadSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [leadPage, setLeadPage] = useState(1);

  const [selectedLead, setSelectedLead] = useState<EnquiryLead | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<{
    isNew: boolean;
    template_key: string;
    title: string;
    trigger_description: string;
    message_text: string;
    is_active: boolean;
    is_system: boolean;
  } | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingSheets, setTestingSheets] = useState(false);

  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [selectedQueueIds, setSelectedQueueIds] = useState<number[]>([]);
  const [selectedTemplateKeys, setSelectedTemplateKeys] = useState<string[]>([]);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    kind: 'leads' | 'queue' | 'templates';
    keys: string[];
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [leadsRes, queueRes, tplRes, cfgRes] = await Promise.all([
        api.enquiries.listLeads(),
        api.enquiries.listQueue(),
        api.enquiries.listTemplates(),
        api.enquiries.getSettings(),
      ]);
      setLeads(leadsRes);
      setQueue(queueRes);
      setTemplates(tplRes);
      setSettings(cfgRes);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load enquiry data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return leads.filter((lead) => {
      if (statusFilter !== 'all' && lead.lead_status !== statusFilter) return false;
      if (priorityFilter !== 'all' && lead.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        lead.lead_id.toLowerCase().includes(q) ||
        lead.whatsapp_number.toLowerCase().includes(q) ||
        lead.contact_name.toLowerCase().includes(q) ||
        (lead.selected_service ?? '').toLowerCase().includes(q)
      );
    });
  }, [leads, leadSearch, statusFilter, priorityFilter]);

  const pagedLeads = useMemo(() => {
    const start = (leadPage - 1) * PAGE_SIZE;
    return filteredLeads.slice(start, start + PAGE_SIZE);
  }, [filteredLeads, leadPage]);

  const pendingQueueCount = useMemo(
    () => queue.filter((q) => q.status === 'pending').length,
    [queue],
  );

  const handleLeadStatusChange = async (leadId: string, nextStatus: string) => {
    try {
      const updated = await api.enquiries.updateLead(leadId, { lead_status: nextStatus });
      setLeads((prev) => prev.map((l) => (l.lead_id === leadId ? updated : l)));
      if (selectedLead?.lead_id === leadId) setSelectedLead(updated);
      toast.success(`Lead ${leadId} marked as ${nextStatus}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update lead');
    }
  };

  const handleQueueToggle = async (item: PersonalCallbackItem) => {
    const nextStatus = item.status === 'pending' ? 'completed' : 'pending';
    try {
      const updated = await api.enquiries.updateQueueItem(item.id, nextStatus);
      setQueue((prev) => prev.map((q) => (q.id === item.id ? updated : q)));
      toast.success(nextStatus === 'completed' ? 'Callback marked completed' : 'Reopened callback');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update queue item');
    }
  };

  const handleSaveTemplate = async () => {
    if (!editingTemplate) return;
    setSavingTemplate(true);
    try {
      if (editingTemplate.isNew) {
        await api.enquiries.createTemplate({
          template_key: editingTemplate.template_key,
          title: editingTemplate.title,
          trigger_description: editingTemplate.trigger_description,
          message_text: editingTemplate.message_text,
          is_active: editingTemplate.is_active,
        });
        toast.success(`Template ${editingTemplate.template_key} created`);
      } else {
        await api.enquiries.updateTemplate(editingTemplate.template_key, {
          title: editingTemplate.title,
          trigger_description: editingTemplate.trigger_description,
          message_text: editingTemplate.message_text,
          is_active: editingTemplate.is_active,
        });
        toast.success(`Template ${editingTemplate.template_key} updated`);
      }
      setEditingTemplate(null);
      const list = await api.enquiries.listTemplates();
      setTemplates(list);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save template');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleResetTemplate = async (key: string) => {
    try {
      await api.enquiries.resetTemplate(key);
      toast.success(`Template ${key} reset to default`);
      const list = await api.enquiries.listTemplates();
      setTemplates(list);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset template');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      if (deleteConfirm.kind === 'leads') {
        if (deleteConfirm.keys.length === 1 && deleteConfirm.keys[0]) {
          await api.enquiries.deleteLead(deleteConfirm.keys[0]);
        } else {
          await api.enquiries.bulkDeleteLeads(deleteConfirm.keys);
        }
        setLeads((prev) => prev.filter((l) => !deleteConfirm.keys.includes(l.lead_id)));
        setSelectedLeadIds((prev) => prev.filter((id) => !deleteConfirm.keys.includes(id)));
        if (selectedLead && deleteConfirm.keys.includes(selectedLead.lead_id)) {
          setSelectedLead(null);
        }
      } else if (deleteConfirm.kind === 'queue') {
        const numIds = deleteConfirm.keys.map((k) => Number(k)).filter(Number.isFinite);
        if (numIds.length === 1 && numIds[0] !== undefined) {
          await api.enquiries.deleteQueueItem(numIds[0]);
        } else {
          await api.enquiries.bulkDeleteQueue(numIds);
        }
        setQueue((prev) => prev.filter((q) => !numIds.includes(q.id)));
        setSelectedQueueIds((prev) => prev.filter((id) => !numIds.includes(id)));
      } else {
        if (deleteConfirm.keys.length === 1 && deleteConfirm.keys[0]) {
          await api.enquiries.deleteTemplate(deleteConfirm.keys[0]);
        } else {
          await api.enquiries.bulkDeleteTemplates(deleteConfirm.keys);
        }
        setTemplates((prev) => prev.filter((t) => !deleteConfirm.keys.includes(t.template_key)));
        setSelectedTemplateKeys((prev) => prev.filter((k) => !deleteConfirm.keys.includes(k)));
      }
      toast.success(`Deleted ${deleteConfirm.label}`);
      setDeleteConfirm(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const updated = await api.enquiries.updateSettings(settings);
      setSettings(updated);
      toast.success('Enquiry Flow settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestSheets = async () => {
    setTestingSheets(true);
    try {
      await api.enquiries.testSheetsWebhook();
      toast.success('Test lead payload sent to Google Sheets webhook');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Google Sheets webhook test failed');
    } finally {
      setTestingSheets(false);
    }
  };

  const tidycalWebhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/tidycal${
          settings?.tidycal_webhook_secret
            ? `?token=${encodeURIComponent(settings.tidycal_webhook_secret)}`
            : ''
        }`
      : '';

  return (
    <div className="space-y-4">
      <Tabs defaultValue="leads" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="leads" className="gap-1.5">
              <ClipboardList className="h-4 w-4" />
              Leads ({leads.length})
            </TabsTrigger>
            <TabsTrigger value="queue" className="gap-1.5">
              <PhoneCall className="h-4 w-4" />
              Personal Queue ({pendingQueueCount})
            </TabsTrigger>
            <TabsTrigger value="templates" className="gap-1.5">
              <FileText className="h-4 w-4" />
              Message Templates ({templates.length})
            </TabsTrigger>
            <TabsTrigger value="settings" className="gap-1.5">
              <Settings2 className="h-4 w-4" />
              Flow Settings
            </TabsTrigger>
          </TabsList>

          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {/* 1. LEADS TAB */}
        <TabsContent value="leads">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">WhatsApp Enquiry Leads</CardTitle>
                <CardDescription>
                  Structured 9-service enquiries with pricing, meeting, document, and SLA flags.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {selectedLeadIds.length > 0 && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() =>
                      setDeleteConfirm({
                        kind: 'leads',
                        keys: selectedLeadIds,
                        label: `${selectedLeadIds.length} lead(s)`,
                      })
                    }
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Delete Selected ({selectedLeadIds.length})
                  </Button>
                )}
                <Button asChild size="sm" variant="outline">
                  <a href={api.enquiries.exportCsvUrl()} download>
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Export CSV
                  </a>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={leadSearch}
                    onChange={(e) => {
                      setLeadSearch(e.target.value);
                      setLeadPage(1);
                    }}
                    placeholder="Search ID, phone, name, or service..."
                    className="pl-9"
                  />
                </div>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => {
                    setStatusFilter(v);
                    setLeadPage(1);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Filter status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    {LEAD_STATUS_OPTIONS.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={priorityFilter}
                  onValueChange={(v) => {
                    setPriorityFilter(v);
                    setLeadPage(1);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Filter priority" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Priorities</SelectItem>
                    <SelectItem value="Urgent">Urgent Only</SelectItem>
                    <SelectItem value="Normal">Normal Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {loading ? (
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full rounded-md" />
                  ))}
                </div>
              ) : pagedLeads.length === 0 ? (
                <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                  No enquiry leads found.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={
                            pagedLeads.length > 0 &&
                            pagedLeads.every((l) => selectedLeadIds.includes(l.lead_id))
                          }
                          onCheckedChange={(checked) => {
                            const pageIds = pagedLeads.map((l) => l.lead_id);
                            setSelectedLeadIds((prev) =>
                              checked
                                ? Array.from(new Set([...prev, ...pageIds]))
                                : prev.filter((id) => !pageIds.includes(id)),
                            );
                          }}
                          aria-label="Select all leads on page"
                        />
                      </TableHead>
                      <TableHead>Lead</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>Service</TableHead>
                      <TableHead>Flags</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Last Activity</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedLeads.map((lead) => (
                      <TableRow key={lead.lead_id}>
                        <TableCell>
                          <Checkbox
                            checked={selectedLeadIds.includes(lead.lead_id)}
                            onCheckedChange={(checked) =>
                              setSelectedLeadIds((prev) =>
                                checked
                                  ? [...prev, lead.lead_id]
                                  : prev.filter((id) => id !== lead.lead_id),
                              )
                            }
                            aria-label={`Select lead ${lead.lead_id}`}
                          />
                        </TableCell>
                        <TableCell className="font-mono text-xs font-medium">
                          <div className="flex items-center gap-1.5">
                            <span>{lead.lead_id}</span>
                            {lead.priority === 'Urgent' && (
                              <Badge variant="destructive" className="text-[10px]">
                                Urgent
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{lead.contact_name || 'Customer'}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {lead.whatsapp_number}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs">
                          <p className="font-medium">{lead.selected_service ?? '—'}</p>
                          {lead.sub_service && (
                            <p className="text-muted-foreground">{lead.sub_service}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {lead.pricing_requested && (
                              <Badge variant="secondary" className="text-[10px]">
                                Pricing
                              </Badge>
                            )}
                            {lead.meeting_status !== 'Not requested' && (
                              <Badge variant="outline" className="text-[10px]">
                                Meeting: {lead.meeting_status}
                              </Badge>
                            )}
                            {lead.document_received && (
                              <Badge variant="outline" className="text-[10px]">
                                Doc
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              lead.lead_status === 'Completed – Review' ||
                              lead.lead_status === 'Converted'
                                ? 'success'
                                : 'secondary'
                            }
                          >
                            {lead.lead_status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDate(lead.last_message_at)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedLead(lead)}
                            >
                              <Eye className="mr-1 h-3.5 w-3.5" />
                              View
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive"
                              title="Delete lead"
                              onClick={() =>
                                setDeleteConfirm({
                                  kind: 'leads',
                                  keys: [lead.lead_id],
                                  label: `lead ${lead.lead_id}`,
                                })
                              }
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
                page={leadPage}
                pageSize={PAGE_SIZE}
                totalItems={filteredLeads.length}
                onPageChange={setLeadPage}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* 2. PERSONAL QUEUE TAB */}
        <TabsContent value="queue">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Personal Response Queue (12h SLA)</CardTitle>
                <CardDescription>
                  Contacts who requested &ldquo;Talk to me directly&rdquo;.
                </CardDescription>
              </div>
              {selectedQueueIds.length > 0 && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() =>
                    setDeleteConfirm({
                      kind: 'queue',
                      keys: selectedQueueIds.map(String),
                      label: `${selectedQueueIds.length} queue item(s)`,
                    })
                  }
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Delete Selected ({selectedQueueIds.length})
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {queue.length === 0 ? (
                <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                  No direct callback requests yet.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={
                            queue.length > 0 &&
                            queue.every((q) => selectedQueueIds.includes(q.id))
                          }
                          onCheckedChange={(checked) =>
                            setSelectedQueueIds(checked ? queue.map((q) => q.id) : [])
                          }
                          aria-label="Select all queue items"
                        />
                      </TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead>Message / Reason</TableHead>
                      <TableHead>Due By</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {queue.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <Checkbox
                            checked={selectedQueueIds.includes(item.id)}
                            onCheckedChange={(checked) =>
                              setSelectedQueueIds((prev) =>
                                checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                              )
                            }
                            aria-label={`Select queue item ${item.id}`}
                          />
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{item.contact_name || 'Customer'}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {item.whatsapp_number}
                          </p>
                        </TableCell>
                        <TableCell className="max-w-md truncate text-xs text-muted-foreground">
                          {item.reason}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDate(item.due_at)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={item.status === 'completed' ? 'success' : 'secondary'}>
                            {item.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleQueueToggle(item)}
                            >
                              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                              {item.status === 'pending' ? 'Mark Done' : 'Reopen'}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive"
                              title="Delete queue item"
                              onClick={() =>
                                setDeleteConfirm({
                                  kind: 'queue',
                                  keys: [String(item.id)],
                                  label: `callback for ${item.whatsapp_number}`,
                                })
                              }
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
            </CardContent>
          </Card>
        </TabsContent>

        {/* 3. MESSAGE TEMPLATES TAB */}
        <TabsContent value="templates">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Enquiry Message Templates (M01–M13)</CardTitle>
                <CardDescription>
                  Edit automated WhatsApp replies or add custom templates. Placeholders:{' '}
                  <code className="text-xs">{'{{consultation_fee}}'}</code>,{' '}
                  <code className="text-xs">{'{{tidycal_url}}'}</code>,{' '}
                  <code className="text-xs">{'{{sla_hours}}'}</code>.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {selectedTemplateKeys.length > 0 && (
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() =>
                      setDeleteConfirm({
                        kind: 'templates',
                        keys: selectedTemplateKeys,
                        label: `${selectedTemplateKeys.length} template(s)`,
                      })
                    }
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Delete Selected ({selectedTemplateKeys.length})
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() =>
                    setEditingTemplate({
                      isNew: true,
                      template_key: '',
                      title: '',
                      trigger_description: '',
                      message_text: '',
                      is_active: true,
                      is_system: false,
                    })
                  }
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Template
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={
                          templates.length > 0 &&
                          templates.every((t) => selectedTemplateKeys.includes(t.template_key))
                        }
                        onCheckedChange={(checked) =>
                          setSelectedTemplateKeys(
                            checked ? templates.map((t) => t.template_key) : [],
                          )
                        }
                        aria-label="Select all templates"
                      />
                    </TableHead>
                    <TableHead>Key</TableHead>
                    <TableHead>Title &amp; Trigger</TableHead>
                    <TableHead>Message Preview</TableHead>
                    <TableHead>Active</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {templates.map((tpl) => (
                    <TableRow key={tpl.template_key}>
                      <TableCell>
                        <Checkbox
                          checked={selectedTemplateKeys.includes(tpl.template_key)}
                          onCheckedChange={(checked) =>
                            setSelectedTemplateKeys((prev) =>
                              checked
                                ? [...prev, tpl.template_key]
                                : prev.filter((k) => k !== tpl.template_key),
                            )
                          }
                          aria-label={`Select template ${tpl.template_key}`}
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold">
                        {tpl.template_key}
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-medium">{tpl.title}</p>
                        <p className="text-xs text-muted-foreground">{tpl.trigger_description}</p>
                      </TableCell>
                      <TableCell className="max-w-sm truncate text-xs text-muted-foreground">
                        {tpl.message_text}
                      </TableCell>
                      <TableCell>
                        <Badge variant={tpl.is_active ? 'success' : 'secondary'}>
                          {tpl.is_active ? 'Active' : 'Disabled'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setEditingTemplate({
                                isNew: false,
                                template_key: tpl.template_key,
                                title: tpl.title,
                                trigger_description: tpl.trigger_description,
                                message_text: tpl.message_text,
                                is_active: tpl.is_active,
                                is_system: tpl.is_system,
                              })
                            }
                          >
                            <Pencil className="mr-1 h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {tpl.is_system && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Reset to default"
                              onClick={() => void handleResetTemplate(tpl.template_key)}
                            >
                              <RotateCcw className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive"
                            title="Delete template"
                            onClick={() =>
                              setDeleteConfirm({
                                kind: 'templates',
                                keys: [tpl.template_key],
                                label: `template ${tpl.template_key}`,
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4. FLOW SETTINGS TAB */}
        <TabsContent value="settings">
          {settings && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Enquiry Automation &amp; Webhook Settings</CardTitle>
                <CardDescription>
                  Configure routing mode, owner WhatsApp alerts, TidyCal booking webhook, and Google
                  Sheets sync.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Automation Mode</Label>
                    <Select
                      value={settings.mode}
                      onValueChange={(v) =>
                        setSettings({ ...settings, mode: v as EnquiryMode })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="hybrid">
                          Hybrid (9-Service Enquiry Flow + AI Fallback)
                        </SelectItem>
                        <SelectItem value="strict_enquiry">
                          Strict Rule-Based Only (M01–M13)
                        </SelectItem>
                        <SelectItem value="ai_only">AI Auto-Reply Only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="owner-wa">Owner WhatsApp Number (for Urgent &amp; Lead Alerts)</Label>
                    <Input
                      id="owner-wa"
                      placeholder="919876543210"
                      value={settings.owner_whatsapp}
                      onChange={(e) =>
                        setSettings({ ...settings, owner_whatsapp: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="owner-name">Owner Name</Label>
                    <Input
                      id="owner-name"
                      value={settings.owner_name}
                      onChange={(e) => setSettings({ ...settings, owner_name: e.target.value })}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="consult-fee">Consultation Fee</Label>
                    <Input
                      id="consult-fee"
                      value={settings.consultation_fee}
                      onChange={(e) =>
                        setSettings({ ...settings, consultation_fee: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tidycal-url">TidyCal Paid Booking URL</Label>
                    <Input
                      id="tidycal-url"
                      value={settings.tidycal_url}
                      onChange={(e) => setSettings({ ...settings, tidycal_url: e.target.value })}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tidycal-secret">TidyCal Webhook Secret Token</Label>
                    <Input
                      id="tidycal-secret"
                      placeholder="Optional shared secret"
                      value={settings.tidycal_webhook_secret}
                      onChange={(e) =>
                        setSettings({ ...settings, tidycal_webhook_secret: e.target.value })
                      }
                    />
                  </div>
                </div>

                {tidycalWebhookUrl && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">TidyCal Webhook Endpoint</p>
                      <p className="truncate font-mono text-muted-foreground">{tidycalWebhookUrl}</p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(tidycalWebhookUrl);
                        toast.success('Copied TidyCal webhook URL');
                      }}
                    >
                      <Copy className="mr-1 h-3.5 w-3.5" />
                      Copy
                    </Button>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="sheets-url">Google Sheets / CRM Webhook URL</Label>
                  <div className="flex gap-2">
                    <Input
                      id="sheets-url"
                      placeholder="https://script.google.com/macros/s/.../exec"
                      value={settings.google_sheets_webhook_url}
                      onChange={(e) =>
                        setSettings({ ...settings, google_sheets_webhook_url: e.target.value })
                      }
                    />
                    <Button
                      variant="outline"
                      onClick={() => void handleTestSheets()}
                      disabled={testingSheets}
                    >
                      {testingSheets ? 'Testing...' : 'Test'}
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="text-sm font-medium">24-Hour Inactivity Reminder (M13)</p>
                    <p className="text-xs text-muted-foreground">
                      Send one follow-up reminder if an enquiry remains incomplete after 24 hours.
                    </p>
                  </div>
                  <Switch
                    checked={settings.reminder_enabled}
                    onCheckedChange={(checked) =>
                      setSettings({ ...settings, reminder_enabled: checked })
                    }
                  />
                </div>

                <div className="flex justify-end">
                  <Button onClick={() => void handleSaveSettings()} disabled={savingSettings}>
                    <Save className="mr-1.5 h-4 w-4" />
                    {savingSettings ? 'Saving...' : 'Save Settings'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* LEAD DETAILS DRAWER */}
      <Sheet open={Boolean(selectedLead)} onOpenChange={(open) => !open && setSelectedLead(null)}>
        <SheetContent className="overflow-y-auto sm:max-w-lg">
          {selectedLead && (
            <div className="space-y-5">
              <SheetHeader>
                <SheetTitle className="flex items-center gap-2">
                  <span>{selectedLead.lead_id}</span>
                  {selectedLead.priority === 'Urgent' && <Badge variant="destructive">Urgent</Badge>}
                </SheetTitle>
                <SheetDescription>
                  {selectedLead.contact_name || 'Customer'} ({selectedLead.whatsapp_number})
                </SheetDescription>
              </SheetHeader>

              <div className="space-y-2">
                <Label>Lead Status</Label>
                <Select
                  value={selectedLead.lead_status}
                  onValueChange={(v) => void handleLeadStatusChange(selectedLead.lead_id, v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_STATUS_OPTIONS.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-xs">
                <div>
                  <span className="text-muted-foreground">Service</span>
                  <p className="font-medium">{selectedLead.selected_service ?? '—'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Meeting Status</span>
                  <p className="font-medium">{selectedLead.meeting_status}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Pricing Asked</span>
                  <p className="font-medium">{selectedLead.pricing_requested ? 'Yes' : 'No'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Document Received</span>
                  <p className="font-medium">{selectedLead.document_received ? 'Yes' : 'No'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Direct Callback</span>
                  <p className="font-medium">
                    {selectedLead.direct_response_requested ? 'Requested (12h SLA)' : 'No'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Collected Answers</Label>
                {Object.keys(selectedLead.answers_json ?? {}).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No answers collected yet.</p>
                ) : (
                  <div className="space-y-2 rounded-lg border p-3 text-xs">
                    {Object.entries(selectedLead.answers_json).map(([k, v]) => (
                      <div key={k} className="border-b pb-2 last:border-0 last:pb-0">
                        <p className="font-medium text-muted-foreground">{k}</p>
                        <p className="mt-0.5 text-sm text-foreground">{v}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* TEMPLATE EDITOR DRAWER */}
      <Sheet
        open={Boolean(editingTemplate)}
        onOpenChange={(open) => !open && setEditingTemplate(null)}
      >
        <SheetContent className="overflow-y-auto sm:max-w-lg">
          {editingTemplate && (
            <div className="space-y-4">
              <SheetHeader>
                <SheetTitle>
                  {editingTemplate.isNew
                    ? 'Add Message Template'
                    : `Edit Template ${editingTemplate.template_key}`}
                </SheetTitle>
                <SheetDescription>
                  Customize the automated WhatsApp reply text.
                </SheetDescription>
              </SheetHeader>

              {editingTemplate.isNew && (
                <div className="space-y-2">
                  <Label htmlFor="tpl-key">Template Key</Label>
                  <Input
                    id="tpl-key"
                    placeholder="M14_CUSTOM"
                    value={editingTemplate.template_key}
                    onChange={(e) =>
                      setEditingTemplate({ ...editingTemplate, template_key: e.target.value })
                    }
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="tpl-title">Title</Label>
                <Input
                  id="tpl-title"
                  value={editingTemplate.title}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, title: e.target.value })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="tpl-trigger">Trigger / Condition</Label>
                <Input
                  id="tpl-trigger"
                  value={editingTemplate.trigger_description}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      trigger_description: e.target.value,
                    })
                  }
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="tpl-msg">Message Text</Label>
                <Textarea
                  id="tpl-msg"
                  rows={8}
                  value={editingTemplate.message_text}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, message_text: e.target.value })
                  }
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label>Active</Label>
                <Switch
                  checked={editingTemplate.is_active}
                  onCheckedChange={(checked) =>
                    setEditingTemplate({ ...editingTemplate, is_active: checked })
                  }
                />
              </div>

              <SheetFooter>
                <Button
                  variant="outline"
                  onClick={() => setEditingTemplate(null)}
                  disabled={savingTemplate}
                >
                  Cancel
                </Button>
                <Button onClick={() => void handleSaveTemplate()} disabled={savingTemplate}>
                  {savingTemplate ? 'Saving...' : 'Save Template'}
                </Button>
              </SheetFooter>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(deleteConfirm)}
        onOpenChange={(open) => !open && !deleting && setDeleteConfirm(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Delete</DialogTitle>
            <DialogDescription>
              Are you sure you want to permanently delete{' '}
              <span className="font-medium text-foreground">{deleteConfirm?.label}</span>? This
              action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteConfirm(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
