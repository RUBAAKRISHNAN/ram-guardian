import { formatShareCode, isSafeUrl, isValidShareCode, type TabPayload, type TransferPreview } from '@ram-guardian/shared';
import { AlertTriangle, Download, KeyRound } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Favicon } from '../components/common';
import { useToast } from '../components/Toast';
import { Button, Card, CardHeader, Checkbox, ConfirmDialog, ErrorState, Input, Notice } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { openTabs } from '../services/tabs';
import { formatRelative } from '../utils/format';

export function ReceivePanel({ initialCode }: { initialCode: string }) {
  const { ensureDevice } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState<TransferPreview | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [newWindow, setNewWindow] = useState(true);

  const lookup = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    if (!isValidShareCode(code)) return setError('Codes are 10 characters, like ABCDE-12345.');
    setBusy(true);
    try {
      const { preview: p } = await api.lookupTransfer(code);
      setPreview(p);
      setChosen(new Set(p.tabs.filter((t) => isSafeUrl(t.url)).map((t) => t.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialCode && isValidShareCode(initialCode)) void lookup();
    // Run once for a code passed in the URL.
  }, []);

  const claim = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const deviceId = await ensureDevice();
      const { claim: result } = await api.claimTransfer(preview.id, code, deviceId, [...chosen]);
      // Re-validate every URL locally before opening, regardless of what the server returned.
      const tabs: TabPayload[] = result.tabs.filter((t) => isSafeUrl(t.url)).map((t) => ({ ...t, faviconUrl: null }));
      const opened = await openTabs(tabs, { newWindow });
      toast.success(`Opened ${opened} tab(s) from ${preview.senderName}`);
      setPreview(null);
      setCode('');
      setConfirm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Claim failed');
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader icon={<KeyRound className="h-4 w-4" />} title="Receive tabs" subtitle="Enter the code shown on the sending profile or device" />
        <form onSubmit={lookup} className="flex flex-wrap items-center gap-2 p-4">
          <Input
            className="w-64"
            placeholder="ABCDE-12345"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={16}
            autoComplete="off"
            spellCheck={false}
            aria-label="Sharing code"
          />
          <Button type="submit" variant="primary" loading={busy && !preview}>
            Preview tabs
          </Button>
        </form>
        {error && (
          <div className="px-4 pb-4">
            <ErrorState message={error} />
          </div>
        )}
      </Card>

      {preview && (
        <Card>
          <CardHeader
            icon={<Download className="h-4 w-4" />}
            title={`${preview.tabs.length} tab(s) from ${preview.senderName}`}
            subtitle={`${preview.senderDeviceName ?? 'Unknown device'} · expires ${formatRelative(preview.expiresAt)} · code ${formatShareCode(code)}`}
            actions={
              <Button variant="primary" size="sm" disabled={chosen.size === 0} onClick={() => setConfirm(true)}>
                Receive {chosen.size} tab(s)
              </Button>
            }
          />
          <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
            {preview.tabs.map((t) => {
              const safe = isSafeUrl(t.url);
              return (
                <li key={t.id} className="flex items-center gap-3 px-4 py-2">
                  <Checkbox
                    label={`Receive ${t.title}`}
                    checked={chosen.has(t.id)}
                    onChange={(on) =>
                      safe &&
                      setChosen((s) => {
                        const n = new Set(s);
                        if (on) n.add(t.id);
                        else n.delete(t.id);
                        return n;
                      })
                    }
                  />
                  <Favicon url={null} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{t.title || t.url}</div>
                    <div className="truncate text-xs text-fg-subtle">{t.url}</div>
                  </div>
                  {!safe && <AlertTriangle className="h-4 w-4 text-danger" aria-label="Unsafe URL blocked" />}
                </li>
              );
            })}
          </ul>
          <div className="border-t border-line p-4">
            <Notice>Check the URLs before opening. The code works once; after you receive, it cannot be used again.</Notice>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirm}
        title={`Open ${chosen.size} tab(s)?`}
        confirmLabel="Open tabs"
        loading={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={claim}
        body={
          <div className="space-y-3">
            <p>The selected URLs will open in this profile. You may need to sign in to sites again — sign-ins are never transferred.</p>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox label="Open in a new window" checked={newWindow} onChange={setNewWindow} />
              Open in a new window
            </label>
          </div>
        }
      />
    </div>
  );
}
