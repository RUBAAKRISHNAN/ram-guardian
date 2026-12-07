import { EXPIRATION_MINUTES, normalizeDomainRule, OPTIMIZATION_MODES, type Device } from '@ram-guardian/shared';
import { Globe, Laptop, Lock, Plus, Server, Share2, ShieldCheck, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { AccountCard } from '../components/AccountCard';
import { MODE_DESCRIPTIONS } from '../background/policy';
import { useToast } from '../components/Toast';
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, Input, Select, Spinner, Toggle, cx } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useSnapshot } from '../hooks/useSnapshot';
import { useStorageValue } from '../hooks/useStorage';
import { api } from '../services/api';
import { HOST_ORIGINS, requestHostAccess, send } from '../services/messaging';
import { INACTIVITY_PRESETS, type DomainRule, type Settings as SettingsT } from '../types';
import { formatRelative } from '../utils/format';

function Row({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3">
      <div className="min-w-0">
        <div className="text-sm text-fg">{title}</div>
        {description && <div className="mt-0.5 text-xs text-fg-subtle">{description}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function serverPermissionPattern(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('Use HTTPS for remote servers; HTTP is allowed only on localhost');
  }
  return `${url.protocol}//${url.hostname}/*`;
}

export function Settings() {
  const { data, error, refresh } = useSnapshot();
  const domainRules = useStorageValue<Record<string, DomainRule>>('domainRules', {});
  const { auth } = useAuth();
  const toast = useToast();
  const [domain, setDomain] = useState('');
  const [custom, setCustom] = useState('');
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [downloadsGranted, setDownloadsGranted] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [serverUrl, setServerUrl] = useState('');
  const [serverAccessGranted, setServerAccessGranted] = useState(false);
  const [profileLabel, setProfileLabel] = useState('');

  useEffect(() => {
    void chrome.permissions.contains({ permissions: ['downloads'] }).then(setDownloadsGranted);
  }, []);
  useEffect(() => {
    if (!data) return;
    setServerUrl(data.settings.serverUrl);
    setProfileLabel(data.settings.profileLabel);
    if (!INACTIVITY_PRESETS.includes(data.settings.inactivityMinutes as (typeof INACTIVITY_PRESETS)[number])) setCustom(String(data.settings.inactivityMinutes));
    // Only initialise form fields once per load.
  }, [data === null]);
  useEffect(() => {
    let active = true;
    try {
      const pattern = serverPermissionPattern(serverUrl);
      void chrome.permissions.contains({ origins: [pattern] }).then((granted) => active && setServerAccessGranted(granted));
    } catch {
      setServerAccessGranted(false);
    }
    return () => {
      active = false;
    };
  }, [serverUrl]);
  useEffect(() => {
    if (!auth) return setDevices(null);
    api.listDevices().then(
      (r) => setDevices(r.items),
      () => setDevices([]),
    );
  }, [auth]);

  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (!data || !domainRules) return <Spinner />;
  const s = data.settings;

  const update = async (patch: Partial<SettingsT>) => {
    try {
      await send({ type: 'updateSettings', patch });
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save settings');
    }
  };

  const addDomain = async () => {
    const pattern = normalizeDomainRule(domain);
    if (!pattern) return toast.error('Enter a website like example.com or *.example.com');
    await send({ type: 'setDomainRule', pattern, protect: true });
    setDomain('');
    toast.success(`${pattern} will never be paused`);
  };

  const protectedTabs = data.tabs.filter((t) => t.rule === 'protected');

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Card>
          <CardHeader icon={<SlidersHorizontal className="h-4 w-4" />} title="Background activity management" />
          <div className="divide-y divide-line">
            <Row title="Automatic management" description="Manage inactive tabs after the inactivity duration. Tabs are never closed or unloaded automatically.">
              <Toggle label="Automatic management" checked={s.autoManage} onChange={(v) => update({ autoManage: v })} />
            </Row>
            <div className="px-4 py-3">
              <div className="text-sm">Inactivity duration</div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {INACTIVITY_PRESETS.map((m) => (
                  <Button key={m} size="sm" variant={s.inactivityMinutes === m ? 'primary' : 'secondary'} onClick={() => (setCustom(''), update({ inactivityMinutes: m }))}>
                    {m} min
                  </Button>
                ))}
                <Input
                  className="w-24"
                  type="number"
                  min={1}
                  max={1440}
                  placeholder="Custom"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                  onBlur={() => {
                    const n = Number(custom);
                    if (custom && Number.isFinite(n) && n >= 1 && n <= 1440) void update({ inactivityMinutes: Math.round(n) });
                    else if (custom) toast.error('Custom duration must be 1–1440 minutes');
                  }}
                  aria-label="Custom inactivity minutes"
                />
              </div>
              <p className="mt-1.5 text-xs text-fg-subtle">Scaled by mode: Normal ×2, Balanced ×1, Aggressive ×½, Emergency ×¼.</p>
            </div>
            <div className="px-4 py-3">
              <div className="text-sm">Optimization mode</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {OPTIMIZATION_MODES.map((mode) => (
                  <button
                    key={mode}
                    onClick={() => update({ mode })}
                    className={cx(
                      'rounded-lg border p-2.5 text-left transition-colors',
                      s.mode === mode ? 'border-accent/50 bg-accent-soft' : 'border-line bg-ink-850 hover:border-line-strong',
                    )}
                  >
                    <div className="text-xs font-semibold">{mode.charAt(0) + mode.slice(1).toLowerCase()}</div>
                    <div className="mt-0.5 text-2xs leading-snug text-fg-subtle">{MODE_DESCRIPTIONS[mode]}</div>
                  </button>
                ))}
              </div>
            </div>
            <Row title="Escalate with memory pressure" description="Raise the effective mode when system memory crosses the thresholds below.">
              <Toggle label="Escalate with memory pressure" checked={s.autoEscalate} onChange={(v) => update({ autoEscalate: v })} />
            </Row>
            <div className="grid grid-cols-3 gap-3 px-4 py-3">
              {(['balanced', 'aggressive', 'emergency'] as const).map((k) => (
                <label key={k} className="text-xs">
                  <span className="label mb-1 block">{k} at %</span>
                  <Input
                    type="number"
                    min={10}
                    max={99}
                    defaultValue={s.memoryThresholds[k]}
                    onBlur={(e) => {
                      const v = Number(e.target.value);
                      const next = { ...s.memoryThresholds, [k]: v };
                      if (!(v >= 10 && v <= 99) || !(next.balanced < next.aggressive && next.aggressive < next.emergency)) {
                        toast.error('Thresholds must be 10–99 and increase from Balanced to Emergency');
                        e.target.value = String(s.memoryThresholds[k]);
                        return;
                      }
                      void update({ memoryThresholds: next });
                    }}
                    aria-label={`${k} threshold`}
                  />
                </label>
              ))}
            </div>
            <Row title="Memory pressure notifications" description="Notify at the emergency threshold (at most every 30 minutes).">
              <Toggle label="Pressure notifications" checked={s.pressureNotifications} onChange={(v) => update({ pressureNotifications: v })} />
            </Row>
          </div>
        </Card>

        <Card>
          <CardHeader icon={<ShieldCheck className="h-4 w-4" />} title="Protection" />
          <div className="divide-y divide-line">
            <Row title="Protect pinned tabs" description="Default on. Individual pinned tabs can still be opted in.">
              <Toggle label="Protect pinned tabs" checked={s.protectPinned} onChange={(v) => update({ protectPinned: v })} />
            </Row>
            <Row title="Protect tabs playing audio" description="Strongly recommended — audio is never interrupted while on.">
              <Toggle label="Protect audible tabs" checked={s.protectAudible} onChange={(v) => update({ protectAudible: v })} />
            </Row>
            <div className="px-4 py-3">
              <div className="text-sm">Protected websites</div>
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addDomain();
                }}
              >
                <Input className="flex-1" placeholder="example.com or *.example.com" value={domain} onChange={(e) => setDomain(e.target.value)} aria-label="Website to protect" />
                <Button type="submit" icon={<Plus className="h-4 w-4" />}>
                  Add
                </Button>
              </form>
              {Object.keys(domainRules).length === 0 ? (
                <p className="mt-2 text-xs text-fg-subtle">No protected websites. Subdomains are included automatically.</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {Object.values(domainRules).map((r) => (
                    <li key={r.pattern} className="flex items-center gap-1 rounded-md border border-line-strong bg-ink-800 py-0.5 pl-2 pr-1 text-xs">
                      <Globe className="h-3 w-3 text-accent" />
                      {r.pattern}
                      <button aria-label={`Remove ${r.pattern}`} className="rounded p-0.5 text-fg-subtle hover:text-danger" onClick={() => send({ type: 'setDomainRule', pattern: r.pattern, protect: false })}>
                        <X className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="text-sm">Protected tabs</span>
                {protectedTabs.length > 0 && (
                  <Button size="sm" variant="ghost" onClick={() => send({ type: 'setTabRule', tabIds: protectedTabs.map((t) => t.id), rule: null }).then(refresh)}>
                    Reset all
                  </Button>
                )}
              </div>
              {protectedTabs.length === 0 ? (
                <p className="mt-1 text-xs text-fg-subtle">Use “Never pause this tab” in the Tab Manager.</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {protectedTabs.map((t) => (
                    <li key={t.id} className="flex items-center justify-between text-xs">
                      <span className="truncate text-fg-muted">{t.title}</span>
                      <button className="text-fg-subtle hover:text-danger" onClick={() => send({ type: 'setTabRule', tabIds: [t.id], rule: null }).then(refresh)}>
                        Reset
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Card>
      </div>

      <div className="space-y-4">
        <AccountCard />

        <Card>
          <CardHeader icon={<Lock className="h-4 w-4" />} title="Permissions & privacy" />
          <div className="divide-y divide-line">
            <Row
              title="Website access for media pausing"
              description={
                data.hostAccess
                  ? 'Granted. RAM Guardian injects a tiny pause/resume script only into tabs it manages.'
                  : 'Optional. Without it, idle tabs rely on Chrome’s native background throttling only.'
              }
            >
              {data.hostAccess ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await chrome.permissions.remove({ origins: HOST_ORIGINS });
                    await refresh();
                  }}
                >
                  Revoke
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={async () => {
                    const ok = await requestHostAccess();
                    toast.show(ok ? 'Website access granted' : 'Website access not granted');
                    await refresh();
                  }}
                >
                  Grant
                </Button>
              )}
            </Row>
            <Row title="Download awareness" description="Optional. Lets RAM Guardian be extra careful while downloads are running.">
              <Toggle
                label="Download awareness"
                checked={downloadsGranted}
                onChange={async (v) => {
                  if (v) setDownloadsGranted(await chrome.permissions.request({ permissions: ['downloads'] }));
                  else {
                    await chrome.permissions.remove({ permissions: ['downloads'] });
                    setDownloadsGranted(false);
                  }
                }}
              />
            </Row>
            <Row title="Cloud analytics" description="Upload event types and counts (never URLs or titles) to your account hourly.">
              <Toggle label="Cloud analytics" checked={s.cloudAnalytics} onChange={(v) => update({ cloudAnalytics: v })} />
            </Row>
            <Row title="Cloud workspace sync" description="Store workspace URLs in your account so other profiles can use them.">
              <Toggle label="Cloud workspace sync" checked={s.cloudWorkspaces} onChange={(v) => update({ cloudWorkspaces: v })} />
            </Row>
            <Row title="Clear local data" description="Deletes local history, memory samples and analytics. Rules and workspaces are kept.">
              <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setConfirmClear(true)}>
                Clear
              </Button>
            </Row>
          </div>
        </Card>

        <Card>
          <CardHeader icon={<Share2 className="h-4 w-4" />} title="Sharing preferences" />
          <div className="divide-y divide-line">
            <Row title="Default expiration">
              <Select className="w-36" value={String(s.defaultShareExpiryMinutes)} onChange={(e) => update({ defaultShareExpiryMinutes: Number(e.target.value) })} aria-label="Default expiration">
                {EXPIRATION_MINUTES.map((m) => (
                  <option key={m} value={m}>
                    {m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? '' : 's'}`}
                  </option>
                ))}
              </Select>
            </Row>
            <Row title="Offer Share & Sleep" description="After a transfer is received, offer to pause the original tabs. Never automatic.">
              <Toggle label="Offer Share & Sleep" checked={s.offerShareAndSleep} onChange={(v) => update({ offerShareAndSleep: v })} />
            </Row>
            <div className="space-y-2 px-4 py-3">
              <label className="label block" htmlFor="profile-label">
                Profile label (shown to receivers)
              </label>
              <Input id="profile-label" value={profileLabel} maxLength={100} onChange={(e) => setProfileLabel(e.target.value)} onBlur={() => profileLabel.trim() && update({ profileLabel: profileLabel.trim() })} />
              <label className="label block pt-1" htmlFor="server-url">
                <Server className="mr-1 inline h-3 w-3" /> Server URL
              </label>
              <Input
                id="server-url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                onBlur={() => {
                  try {
                    const u = new URL(serverUrl);
                    if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) throw new Error();
                    void update({ serverUrl: u.origin });
                  } catch {
                    toast.error('Use an https:// URL (http is only allowed for localhost)');
                    setServerUrl(s.serverUrl);
                  }
                }}
              />
              {!serverAccessGranted && (
                <Button
                  className="mt-2"
                  size="sm"
                  onClick={async () => {
                    try {
                      const pattern = serverPermissionPattern(serverUrl);
                      const granted = await chrome.permissions.request({ origins: [pattern] });
                      setServerAccessGranted(granted);
                      if (!granted) toast.show('Server access was not granted');
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : 'Could not request server access');
                    }
                  }}
                >
                  Grant server access
                </Button>
              )}
            </div>
          </div>
        </Card>

        {auth && (
          <Card>
            <CardHeader icon={<Laptop className="h-4 w-4" />} title="Devices" subtitle="Browser profiles signed in to your account" />
            {devices === null ? (
              <Spinner />
            ) : devices.length === 0 ? (
              <EmptyState title="No devices" />
            ) : (
              <ul className="divide-y divide-line">
                {devices.map((d) => (
                  <li key={d.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <div>
                      <div className="text-sm text-fg">
                        {d.profileLabel} {d.id === auth.deviceId && <Badge tone="accent">This profile</Badge>}
                      </div>
                      <div className="text-fg-subtle">
                        {d.deviceName} · last seen {formatRelative(d.lastSeen)}
                      </div>
                    </div>
                    {d.id !== auth.deviceId && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await api.deleteDevice(d.id);
                          setDevices((xs) => xs?.filter((x) => x.id !== d.id) ?? null);
                        }}
                      >
                        Remove
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        danger
        title="Clear local data?"
        body="Event history, memory samples and daily analytics on this profile will be deleted."
        confirmLabel="Clear data"
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          await chrome.storage.local.remove(['events', 'memory', 'daily', 'cloudAnalyticsCursor']);
          setConfirmClear(false);
          toast.success('Local activity data cleared');
        }}
      />
    </div>
  );
}
