import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-server';

const RAW_API_URL = (
  process.env.BACKEND_INTERNAL_URL
    ? `${process.env.BACKEND_INTERNAL_URL.replace(/\/+$/, '')}/api/v1`
    : process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api/v1'
).replace(/\/+$/, '');

const API_BASE = RAW_API_URL.endsWith('/api/v1') ? RAW_API_URL : `${RAW_API_URL}/api/v1`;

function routeForRole(role?: string): string {
  if (role === 'admin') return '/admin';
  if (role === 'rider') return '/rider/dispatch';
  return '/customer';
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const errDesc = searchParams.get('error_description');

  if (errDesc) {
    return NextResponse.redirect(`${origin}/auth?error=${encodeURIComponent(errDesc)}`);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/auth`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(`${origin}/auth?error=${encodeURIComponent(error.message)}`);
    }
  }

  const { data } = await supabase.auth.getSession();
  const session = data?.session;
  if (!session?.access_token) {
    return NextResponse.redirect(`${origin}/auth?verified=1`);
  }

  let target = '/customer';
  try {
    const meta = (session.user?.user_metadata || {}) as Record<string, unknown>;
    const res = await fetch(`${API_BASE}/auth/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        full_name: typeof meta.full_name === 'string' ? meta.full_name : undefined,
        phone: typeof meta.phone === 'string' ? meta.phone : undefined,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      target = routeForRole(json?.data?.role);
    }
  } catch {
    // Fall back to /customer if backend sync is temporarily unreachable
  }

  return NextResponse.redirect(`${origin}${target}`);
}
