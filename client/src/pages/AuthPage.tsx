import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { z } from 'zod';
import { Wallet } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { errorMessage } from '../lib/api';
import { Button, Card, ErrorText, Field, Input } from '../components/ui';
import { ThemeToggle } from '../components/ThemeToggle';

// Mirrors the server's rules so most mistakes are caught instantly; the server remains the authority.
const schema = z.object({
  email: z.string().trim().pipe(z.email('Enter a valid email')),
  password: z.string().min(8, 'Use at least 8 characters').max(72, 'Use at most 72 characters'),
});

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string[]; password?: string[] }>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;
  const isLogin = mode === 'login';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) return setFieldErrors(z.flattenError(parsed.error).fieldErrors);
    setFieldErrors({});
    setBusy(true);
    try {
      await (isLogin ? login : register)(parsed.data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="relative grid min-h-screen place-items-center px-4">
      <div className="absolute right-5 top-5">
        <ThemeToggle />
      </div>
      <Card accent="#8b5cf6" className="w-full max-w-md p-8 sm:p-10">
        <span className="mb-6 grid size-14 place-items-center rounded-2xl border border-line bg-surface-2 text-violet-500">
          <Wallet className="size-6" />
        </span>
        <h1 className="title-gradient text-4xl font-extrabold tracking-tight">{isLogin ? 'Welcome back' : 'Create account'}</h1>
        <p className="mb-8 mt-2 text-muted">{isLogin ? 'Log in to track your spending.' : 'Start tracking where your money goes.'}</p>

        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" error={fieldErrors.email?.[0]}>
            <Input type="email" autoComplete="email" autoFocus placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Password" error={fieldErrors.password?.[0]}>
            <Input
              type="password"
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <ErrorText>{error}</ErrorText>
          <Button type="submit" loading={busy} className="w-full py-3">
            {isLogin ? 'Log in' : 'Sign up'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          {isLogin ? 'New here?' : 'Already have an account?'}{' '}
          <Link to={isLogin ? '/register' : '/login'} className="font-semibold text-fg underline">
            {isLogin ? 'Create an account' : 'Log in'}
          </Link>
        </p>
      </Card>
    </div>
  );
}
