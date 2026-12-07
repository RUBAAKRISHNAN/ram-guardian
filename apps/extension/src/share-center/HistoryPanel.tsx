import type { Paginated, TransferSummary } from '@ram-guardian/shared';
import { ArrowDownLeft, ArrowUpRight, Ban, History } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Spinner } from '../components/ui';
import { api } from '../services/api';
import { formatRelative } from '../utils/format';

const TONE = { pending: 'accent', claimed: 'ok', revoked: 'default', expired: 'warn' } as const;

export function HistoryPanel() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<TransferSummary> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.listTransfers(page));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load transfers');
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (id: string) => {
    try {
      await api.revokeTransfer(id);
      toast.success('Transfer revoked');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not revoke');
    }
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <Card>
      <CardHeader icon={<History className="h-4 w-4" />} title="Transfer history" subtitle={data ? `${data.total} transfer(s)` : undefined} />
      {error ? (
        <div className="p-4">
          <ErrorState message={error} onRetry={load} />
        </div>
      ) : !data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <EmptyState icon={<History className="h-5 w-5" />} title="No transfers yet" body="Sent and received transfers appear here." />
      ) : (
        <>
          <table className="w-full text-left text-xs">
            <thead className="label border-b border-line">
              <tr>
                <th className="px-4 py-2 font-medium">Direction</th>
                <th className="px-4 py-2 font-medium">Tabs</th>
                <th className="px-4 py-2 font-medium">Devices</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Created</th>
                <th className="px-4 py-2 font-medium">Expires</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((t) => (
                <tr key={t.id} className="hover:bg-ink-850">
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-1.5">
                      {t.direction === 'sent' ? <ArrowUpRight className="h-3.5 w-3.5 text-accent" /> : <ArrowDownLeft className="h-3.5 w-3.5 text-ok" />}
                      {t.direction === 'sent' ? 'Sent' : 'Received'}
                    </span>
                  </td>
                  <td className="num px-4 py-2.5">{t.tabCount}</td>
                  <td className="px-4 py-2.5 text-fg-muted">
                    {t.senderDeviceName ?? '—'} → {t.receiverDeviceName ?? '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone={TONE[t.status]}>{t.status}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-fg-muted">{formatRelative(t.createdAt)}</td>
                  <td className="px-4 py-2.5 text-fg-muted">{t.status === 'pending' ? formatRelative(t.expiresAt) : '—'}</td>
                  <td className="px-4 py-2.5 text-right">
                    {t.status === 'pending' && t.direction === 'sent' && (
                      <Button size="sm" variant="ghost" icon={<Ban className="h-3.5 w-3.5" />} onClick={() => revoke(t.id)}>
                        Revoke
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-2 text-xs text-fg-muted">
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              Page {page} of {pages}
              <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
