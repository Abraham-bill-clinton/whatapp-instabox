import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Download,
  MessageSquareText,
  RefreshCw,
  Search,
  User,
  Users,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { ChatMessage, ChatSummary } from '@/types/automation';
import { DeviceRequiredBanner } from '@/components/layout/DeviceRequiredBanner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

type ChatHistoryPageProps = {
  connected: boolean;
};

const CHATS_PAGE_SIZE = 8;

function formatTimestamp(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export function ChatHistoryPage({ connected }: ChatHistoryPageProps) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loadingChats, setLoadingChats] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [selectedJid, setSelectedJid] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loadingMessages && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [messages, loadingMessages, selectedJid]);

  const loadChats = useCallback(async () => {
    if (!connected) {
      setChats([]);
      setSelectedJid(null);
      setMessages([]);
      setLoadingChats(false);
      return;
    }

    setLoadingChats(true);
    setError(null);
    try {
      const data = await api.chats.list();
      setChats(data);
      const firstChat = data[0];
      if (firstChat && (!selectedJid || !data.some((c) => c.remote_jid === selectedJid))) {
        setSelectedJid(firstChat.remote_jid);
      } else if (!firstChat) {
        setSelectedJid(null);
        setMessages([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chat history');
    } finally {
      setLoadingChats(false);
    }
  }, [connected, selectedJid]);

  useEffect(() => {
    void loadChats();
  }, [loadChats]);

  const loadMessages = useCallback(
    async (remoteJid: string) => {
      if (!connected) return;
      setLoadingMessages(true);
      setError(null);
      try {
        const data = await api.chats.messages(remoteJid, 120);
        setMessages(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load messages');
      } finally {
        setLoadingMessages(false);
      }
    },
    [connected],
  );

  useEffect(() => {
    if (selectedJid) {
      void loadMessages(selectedJid);
    }
  }, [selectedJid, loadMessages]);

  const filteredChats = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return chats;
    return chats.filter(
      (chat) =>
        chat.display_name.toLowerCase().includes(query) ||
        (chat.phone_number ?? '').toLowerCase().includes(query) ||
        chat.remote_jid.toLowerCase().includes(query) ||
        chat.last_message.toLowerCase().includes(query),
    );
  }, [chats, search]);

  const totalPages = Math.max(1, Math.ceil(filteredChats.length / CHATS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedChats = useMemo(() => {
    const start = (safePage - 1) * CHATS_PAGE_SIZE;
    return filteredChats.slice(start, start + CHATS_PAGE_SIZE);
  }, [filteredChats, safePage]);

  const selectedChat = useMemo(
    () => chats.find((c) => c.remote_jid === selectedJid) ?? null,
    [chats, selectedJid],
  );

  if (!connected) {
    return (
      <DeviceRequiredBanner
        title="No WhatsApp Device Linked"
        description="Pair your WhatsApp device using the button in the top-right to browse synced chat history, AI reply threads, and export conversations."
      />
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:h-[calc(100vh-8.5rem)] lg:grid-cols-12">
        <Card className="flex min-h-0 min-w-0 flex-col overflow-hidden lg:col-span-5 xl:col-span-4">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-base">Conversations</CardTitle>
                <CardDescription>
                  {chats.length} synced {chats.length === 1 ? 'thread' : 'threads'}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => void loadChats()}
                disabled={loadingChats}
                title="Refresh conversations"
              >
                <RefreshCw className={`h-4 w-4 ${loadingChats ? 'animate-spin' : ''}`} />
              </Button>
            </div>

            <div className="relative mt-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search contact, group, or text..."
                className="pl-9"
              />
            </div>
          </CardHeader>

          <CardContent className="flex min-h-0 flex-1 flex-col justify-between gap-3 pt-0">
            {loadingChats ? (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full rounded-lg" />
                ))}
              </div>
            ) : pagedChats.length === 0 ? (
              <div className="flex flex-1 items-center justify-center py-10 text-center text-sm text-muted-foreground">
                No conversations match your filter.
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
                <div className="space-y-2 pb-1">
                  {pagedChats.map((chat) => {
                    const isActive = chat.remote_jid === selectedJid;
                    return (
                      <button
                        key={chat.remote_jid}
                        type="button"
                        onClick={() => setSelectedJid(chat.remote_jid)}
                        className={`w-full rounded-lg border p-3 text-left transition-all duration-150 hover:-translate-y-[1px] active:scale-[0.99] ${
                          isActive
                            ? 'border-primary/60 bg-primary/5 shadow-xs'
                            : 'border-border bg-card hover:bg-muted/60'
                        }`}
                      >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            {chat.is_group ? (
                              <Users className="h-4 w-4" />
                            ) : (
                              <User className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {chat.display_name}
                            </p>
                            {chat.phone_number && chat.display_name !== chat.phone_number && (
                              <p className="truncate font-mono text-[11px] text-muted-foreground">
                                {chat.phone_number}
                              </p>
                            )}
                            <p className="truncate text-xs text-muted-foreground">
                              {chat.last_message || '(no text)'}
                            </p>
                          </div>
                        </div>
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          {chat.message_count}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>{chat.is_group ? 'Group' : 'Direct'}</span>
                        <span>{formatTimestamp(chat.last_message_at)}</span>
                      </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredChats.length > 0 && (
              <div className="flex items-center justify-between gap-2 border-t pt-3">
                <p className="text-xs text-muted-foreground">
                  Page <span className="font-medium text-foreground">{safePage}</span> of{' '}
                  <span className="font-medium text-foreground">{totalPages}</span>{' '}
                  <span className="hidden sm:inline">({filteredChats.length})</span>
                </p>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setPage(safePage - 1)}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage(safePage + 1)}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="flex min-h-0 min-w-0 flex-col overflow-hidden lg:col-span-7 xl:col-span-8">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 truncate text-base">
                <MessageSquareText className="h-4 w-4 shrink-0 text-primary" />
                <span className="truncate">
                  {selectedChat ? selectedChat.display_name : 'Select a conversation'}
                </span>
              </CardTitle>
              <CardDescription className="truncate font-mono text-xs">
                {selectedChat
                  ? selectedChat.phone_number ?? selectedChat.remote_jid
                  : 'Choose a thread on the left to inspect messages'}
              </CardDescription>
            </div>

            {selectedChat && (
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadMessages(selectedChat.remote_jid)}
                  disabled={loadingMessages}
                >
                  <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loadingMessages ? 'animate-spin' : ''}`} />
                  Refresh
                </Button>
                <Button asChild size="sm">
                  <a href={api.chats.exportUrl(selectedChat.remote_jid)} download>
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Export JSON
                  </a>
                </Button>
              </div>
            )}
          </CardHeader>

          <CardContent className="flex min-h-0 flex-1 flex-col bg-muted/20 p-0">
            {!selectedChat ? (
              <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
                Select a conversation to view message history.
              </div>
            ) : loadingMessages ? (
              <div className="space-y-3 p-6">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-3/4 rounded-lg" />
                ))}
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
                No messages stored for this conversation yet.
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-5">
                <div className="space-y-3">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.from_me ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] overflow-hidden rounded-xl px-3.5 py-2.5 text-sm shadow-xs sm:max-w-[75%] ${
                          msg.from_me
                            ? 'bg-primary text-primary-foreground'
                            : 'border bg-card text-foreground'
                        }`}
                      >
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] opacity-80">
                          <span className="font-medium">
                            {msg.from_me ? 'You' : msg.push_name}
                          </span>
                          {msg.is_ai_reply && (
                            <Badge
                              variant="secondary"
                              className="h-4 gap-1 px-1.5 text-[10px]"
                            >
                              <Bot className="h-2.5 w-2.5" />
                              AI Reply
                            </Badge>
                          )}
                          {msg.message_type !== 'conversation' && (
                            <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                              {msg.message_type}
                            </Badge>
                          )}
                        </div>

                        <p className="whitespace-pre-wrap break-words">
                          {msg.text_content || '(media / empty message)'}
                        </p>

                        <p className="mt-1.5 text-right text-[10px] opacity-70">
                          {formatTimestamp(msg.sent_at)}
                        </p>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
