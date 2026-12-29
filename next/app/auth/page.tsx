'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { Logo, ThemeButton } from '@/components/ui';
import { authApi } from '@/lib/api';
import { useApp } from '@/lib/store';

function routeForRole(role?: string): string {
  if (role === 'admin') return '/admin';
  if (role === 'rider') return '/rider/dispatch';
  return '/customer';
}

export default function AuthPage() {
  const router = useRouter();
  const { apiOnline, authUser, login, register, toast } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [canResend, setCanResend] = useState(false);

  useEffect(() => {
    if (authUser?.role) {
      router.replace(routeForRole(authUser.role));
    }
  }, [authUser, router]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get('error');
    const verified = params.get('verified');
    if (errParam) setError(errParam);
    if (verified === '1') {
      setVerifyNotice('Email verified! You can now sign in with your email and password.');
    }
  }, []);

  const onResend = async () => {
    if (!email.trim()) {
      setError('Enter your email address above first.');
      return;
    }
    setResending(true);
    setError(null);
    try {
      await authApi.resendVerificationEmail(email.trim());
      setVerifyNotice(`Verification email resent to ${email.trim()}. Check your inbox and spam folder.`);
      toast('Verification email sent');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification email');
    } finally {
      setResending(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerifyNotice(null);
    setCanResend(false);
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await login(email.trim(), password);
        if (!res.ok) {
          setError(res.error || 'Unable to sign in');
          if (res.code === 'email_not_confirmed') {
            setCanResend(true);
          }
          return;
        }
        toast('Signed in');
        router.push(routeForRole(typeof res.value === 'string' ? res.value : undefined));
      } else {
        const res = await register({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          password,
        });
        if (!res.ok) {
          setError(res.error || 'Unable to create account');
          return;
        }
        if (res.value === 'signed_in') {
          toast('Account created & signed in');
          router.push('/customer');
          return;
        }
        setVerifyNotice(
          `We sent a verification link to ${email.trim()}. Open the link in your email to activate your account, then sign in.`,
        );
        setCanResend(true);
        setPassword('');
      }
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = {
    height: 44,
    padding: '0 14px',
    borderRadius: 12,
    border: '1px solid var(--border)',
    background: 'var(--input)',
  } as const;

  return (
    <div className="role-wrap">
      <div className="role-box" style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link href="/customer"><Logo label="SparkDrop" rounded /></Link>
          <ThemeButton />
        </div>

        <div className="card" style={{ padding: 24, display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h1 style={{ fontSize: 24, margin: 0 }}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </h1>
            <span className="chip" style={{ fontSize: 11 }}>
              {apiOnline ? 'API live' : 'API offline'}
            </span>
          </div>

          <div className="pills" style={{ width: '100%' }}>
            <button
              type="button"
              className={`pill${mode === 'login' ? ' on' : ''}`}
              style={{ flex: 1 }}
              onClick={() => { setMode('login'); setError(null); setVerifyNotice(null); setCanResend(false); }}
            >
              Sign in
            </button>
            <button
              type="button"
              className={`pill${mode === 'register' ? ' on' : ''}`}
              style={{ flex: 1 }}
              onClick={() => { setMode('register'); setError(null); setVerifyNotice(null); setCanResend(false); }}
            >
              Register
            </button>
          </div>

          {verifyNotice && (
            <div
              style={{
                padding: 12,
                borderRadius: 12,
                border: '1px solid var(--green)',
                background: 'var(--badge-bg)',
                color: 'var(--badge-text)',
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              <b>Verify your email:</b> {verifyNotice}
            </div>
          )}

          <form onSubmit={onSubmit} style={{ display: 'grid', gap: 12 }}>
            {mode === 'register' && (
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Full name
                <input
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Wanjiku Mwangi"
                  style={inputStyle}
                />
              </label>
            )}

            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                style={inputStyle}
              />
            </label>

            {mode === 'register' && (
              <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
                M-Pesa Phone (optional)
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0712345678"
                  style={inputStyle}
                />
              </label>
            )}

            <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
              Password
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                style={inputStyle}
              />
            </label>

            {error && (
              <p className="danger" style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>
                {error}
              </p>
            )}

            {canResend && (
              <button
                type="button"
                className="btn ghost block"
                onClick={onResend}
                disabled={resending}
              >
                {resending ? 'Sending…' : 'Resend verification email'}
              </button>
            )}

            <button className="btn block" type="submit" disabled={busy}>
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
              <Icon name="arrow" size={16} />
            </button>
          </form>

          <Link href="/customer" className="back" style={{ margin: 0, justifyContent: 'center' }}>
            Continue shopping as guest
          </Link>
        </div>
      </div>
    </div>
  );
}
