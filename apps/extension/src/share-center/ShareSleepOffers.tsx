import { Moon } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../components/Toast';
import { Button, Card, CardHeader, ConfirmDialog } from '../components/ui';
import { useStorageValue } from '../hooks/useStorage';
import { send } from '../services/messaging';
import type { ManageResult, ShareSleepTransfer } from '../types';
import { summarizeResults } from '../utils/results';

export function ShareSleepOffers() {
  const transfers = useStorageValue<ShareSleepTransfer[]>('shareSleepTransfers', []);
  const toast = useToast();
  const [selected, setSelected] = useState<ShareSleepTransfer | null>(null);
  const [busy, setBusy] = useState(false);
  const offers = transfers?.filter((transfer) => transfer.status === 'offer') ?? [];

  const act = async (transfer: ShareSleepTransfer, action: 'manageShareOriginals' | 'dismissShareOffer') => {
    setBusy(true);
    try {
      if (action === 'manageShareOriginals') {
        const results = await send<ManageResult[]>({ type: action, transferId: transfer.id });
        toast.success(summarizeResults(results));
      } else {
        await send({ type: action, transferId: transfer.id });
        toast.success('Original tabs will keep running');
      }
      setSelected(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the original tabs');
    } finally {
      setBusy(false);
    }
  };

  if (!offers.length) return null;

  return (
    <>
      <Card>
        <CardHeader icon={<Moon className="h-4 w-4" />} title="Share & Sleep" subtitle="Transfers received on another profile" />
        <ul className="divide-y divide-line">
          {offers.map((offer) => (
            <li key={offer.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="text-sm text-fg">
                The receiver claimed this transfer. Manage {offer.sourceTabIds.length} original tab(s)?
                <span className="mt-0.5 block text-xs text-fg-subtle">They stay open. Protected tabs are not overridden.</span>
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => setSelected(offer)}>
                  Review options
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void act(offer, 'dismissShareOffer')}>
                  Keep running
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <ConfirmDialog
        open={selected !== null}
        title="Manage the original tabs?"
        confirmLabel="Manage tabs"
        loading={busy}
        onCancel={() => setSelected(null)}
        onConfirm={() => selected && void act(selected, 'manageShareOriginals')}
        body={
          <p>
            RAM Guardian will apply only supported background activity management to these {selected?.sourceTabIds.length ?? 0} tab(s). It will
            recheck protection rules, leave protected tabs alone, and will not close or unload anything.
          </p>
        }
      />
    </>
  );
}
