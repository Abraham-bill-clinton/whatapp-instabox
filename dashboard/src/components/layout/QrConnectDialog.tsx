import { useCallback, useEffect, useState } from 'react';
import { QrCode, RefreshCw, RotateCcw, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { QrConnectResponse } from '@/types/automation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type QrConnectDialogProps = {
  connected: boolean;
  ownerJid: string | null;
  profileName: string | null;
  onStatusRefresh: () => void;
};

export function QrConnectDialog({
  connected,
  ownerJid,
  profileName,
  onStatusRefresh,
}: QrConnectDialogProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'qr' | 'phone'>('qr');
  const [loading, setLoading] = useState(false);
  const [qrData, setQrData] = useState<QrConnectResponse | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [pairingCode, setPairingCode] = useState<string | null>(null);

  const handleFetchQr = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.whatsapp.connect();
      if (res.connected) {
        onStatusRefresh();
        setOpen(false);
        return;
      }
      setQrData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate QR code');
    } finally {
      setLoading(false);
    }
  }, [onStatusRefresh]);

  const handleRequestPairCode = async () => {
    if (!phoneNumber.trim()) {
      toast.error('Enter your phone number with country code (e.g. 919876543210)');
      return;
    }
    setLoading(true);
    try {
      const res = await api.whatsapp.pairCode(phoneNumber);
      setPairingCode(res.pairingCode);
      toast.success('Pairing code generated — enter it in WhatsApp on your phone');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate pairing code');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSession = async () => {
    setLoading(true);
    try {
      await api.whatsapp.reset();
      setQrData(null);
      setPairingCode(null);
      toast.success('WhatsApp session reset — generating fresh QR');
      if (mode === 'qr') {
        await handleFetchQr();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to reset session');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await api.whatsapp.logout();
      toast.success('WhatsApp session disconnected');
      setQrData(null);
      setPairingCode(null);
      setOpen(false);
      onStatusRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to disconnect');
    } finally {
      setLoading(false);
    }
  };

  // Auto-poll connection state every 3s while pairing dialog is open
  useEffect(() => {
    if (!open || connected) return;
    const pollTimer = setInterval(() => {
      void api.whatsapp
        .getStatus()
        .then((status) => {
          if (status.connected) {
            toast.success('WhatsApp device paired successfully');
            onStatusRefresh();
            setOpen(false);
          }
        })
        .catch(() => {
          // Ignore transient polling errors
        });
    }, 3000);
    return () => clearInterval(pollTimer);
  }, [open, connected, onStatusRefresh]);

  // Auto-refresh QR every 25s before WhatsApp expires it
  useEffect(() => {
    if (!open || connected || mode !== 'qr') return;
    const qrTimer = setInterval(() => {
      void handleFetchQr();
    }, 25000);
    return () => clearInterval(qrTimer);
  }, [open, connected, mode, handleFetchQr]);

  const qrSrc = qrData?.base64
    ? qrData.base64.startsWith('data:')
      ? qrData.base64
      : `data:image/png;base64,${qrData.base64}`
    : null;

  const formattedNumber = ownerJid ? ownerJid.replace(/@s\.whatsapp\.net$/, '') : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen && !connected && mode === 'qr') {
          void handleFetchQr();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant={connected ? 'outline' : 'default'} size="sm">
          <QrCode />
          {connected ? 'Manage Device' : 'Pair WhatsApp'}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>WhatsApp Device Pairing</DialogTitle>
          <DialogDescription>
            {connected
              ? 'Your WhatsApp account is paired and active.'
              : 'Link your WhatsApp via QR code or 8-digit phone number pairing code.'}
          </DialogDescription>
        </DialogHeader>

        {connected ? (
          <div className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Linked Number</span>
              <Badge variant="success">+{formattedNumber ?? 'Connected'}</Badge>
            </div>
            {profileName && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Profile Name</span>
                <span className="font-medium">{profileName}</span>
              </div>
            )}
          </div>
        ) : (
          <Tabs
            value={mode}
            onValueChange={(v) => {
              const nextMode = v as 'qr' | 'phone';
              setMode(nextMode);
              if (nextMode === 'qr' && !qrSrc) {
                void handleFetchQr();
              }
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="qr">
                <QrCode className="mr-1.5 h-3.5 w-3.5" />
                Scan QR Code
              </TabsTrigger>
              <TabsTrigger value="phone">
                <Smartphone className="mr-1.5 h-3.5 w-3.5" />
                Phone Number
              </TabsTrigger>
            </TabsList>

            <TabsContent value="qr" className="flex flex-col items-center gap-3 pt-4">
              {qrSrc ? (
                <img
                  src={qrSrc}
                  alt="WhatsApp Pairing QR Code"
                  className="h-56 w-56 rounded-lg border bg-background p-2"
                />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                  {loading ? 'Generating fresh QR code...' : 'Click Refresh QR to load'}
                </div>
              )}
              <p className="text-center text-xs text-muted-foreground">
                Auto-refreshes every 25s and closes automatically once linked.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleFetchQr()}
                disabled={loading}
              >
                <RefreshCw className={loading ? 'animate-spin' : ''} />
                Refresh QR
              </Button>
            </TabsContent>

            <TabsContent value="phone" className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label htmlFor="pair-phone">WhatsApp Number (with country code)</Label>
                <Input
                  id="pair-phone"
                  placeholder="919876543210"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  On your phone: WhatsApp → Linked Devices → Link a Device → Link with phone number instead.
                </p>
              </div>

              {pairingCode && (
                <div className="overflow-hidden rounded-lg border bg-muted/40 p-4 text-center">
                  <p className="text-xs text-muted-foreground">Enter this code on your phone</p>
                  <p className="mt-1 break-all font-mono text-2xl font-bold tracking-widest text-primary">
                    {pairingCode}
                  </p>
                </div>
              )}

              <Button
                className="w-full"
                onClick={() => void handleRequestPairCode()}
                disabled={loading}
              >
                {loading ? 'Generating Code...' : 'Get 8-Digit Pairing Code'}
              </Button>
            </TabsContent>
          </Tabs>
        )}

        <DialogFooter className="flex-row justify-between sm:justify-between">
          {connected ? (
            <Button variant="destructive" onClick={() => void handleLogout()} disabled={loading}>
              Disconnect WhatsApp
            </Button>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleResetSession()}
                disabled={loading}
              >
                <RotateCcw />
                Reset Session
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  onStatusRefresh();
                  setOpen(false);
                }}
              >
                Close
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
