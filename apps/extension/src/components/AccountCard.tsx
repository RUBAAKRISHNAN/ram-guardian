import { CloudOff, LogIn, LogOut, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from './Toast';
import { Button, Card, CardHeader, ErrorState, Input, Spinner } from './ui';

/** Sign-in / registration. Cloud features need it; everything local works without it. */
export function AccountCard({ reason }: { reason?: string }) {
  const { auth, loading, login, register, logout } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <Card><Spinner /></Card>;

  if (auth) {
    return (
      <Card>
        <CardHeader
          icon={<UserRound className="h-4 w-4" />}
          title={auth.user.name}
          subtitle={`${auth.user.email} · session expires ${new Date(auth.expiresAt).toLocaleDateString()}`}
          actions={
            <Button
              size="sm"
              variant="ghost"
              icon={<LogOut className="h-3.5 w-3.5" />}
              onClick={async () => {
                await logout().catch(() => undefined);
                toast.success('Signed out');
              }}
            >
              Sign out
            </Button>
          }
        />
      </Card>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(email, password);
      else await register(name, email, password);
      setPassword('');
      toast.success('Signed in. This browser profile is registered as a device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader icon={<CloudOff className="h-4 w-4" />} title="Sign in for cloud features" subtitle={reason ?? 'Required for cross-profile sharing and cloud sync'} />
      <form onSubmit={submit} className="space-y-3 p-4">
        {error && <ErrorState message={error} />}
        {mode === 'register' && (
          <Input placeholder="Name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} aria-label="Name" />
        )}
        <Input type="email" placeholder="Email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Email" />
        <Input
          type="password"
          placeholder={mode === 'register' ? 'Password (10+ chars, letters and numbers)' : 'Password'}
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={mode === 'register' ? 10 : 1}
          aria-label="Password"
        />
        <div className="flex items-center justify-between">
          <button type="button" className="text-xs text-accent hover:underline" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'Create an account' : 'I already have an account'}
          </button>
          <Button type="submit" variant="primary" loading={busy} icon={<LogIn className="h-4 w-4" />}>
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
