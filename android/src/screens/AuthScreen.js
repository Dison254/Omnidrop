import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../store';
import { Logo, Screen, makeStyles } from '../components/ui';
import { API_BASE_URL } from '../config';
import { radius } from '../theme';

const useS = makeStyles((c) => ({
  wrap: { flex: 1, padding: 20, justifyContent: 'center', gap: 14 },
  card: {
    backgroundColor: c.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: 18,
    gap: 12,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: c.text, fontSize: 22, fontWeight: '900' },
  chip: {
    borderWidth: 1,
    borderColor: c.green,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipText: { color: c.greenText, fontSize: 10, fontWeight: '800' },
  sub: { color: c.muted, fontSize: 11 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: c.cardAlt,
    borderRadius: radius.pill,
    padding: 3,
    borderWidth: 1,
    borderColor: c.border,
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
  tabOn: { backgroundColor: c.green },
  tabText: { color: c.text, fontSize: 12, fontWeight: '800' },
  tabTextOn: { color: c.onGreen },
  label: { color: c.text, fontSize: 12, fontWeight: '700', marginBottom: 4 },
  input: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
    color: c.text,
    fontSize: 13,
  },
  err: { color: c.danger, fontSize: 12, fontWeight: '700' },
  ok: { color: c.greenText, fontSize: 12, fontWeight: '700' },
  btn: {
    height: 46,
    borderRadius: radius.pill,
    backgroundColor: c.green,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  btnText: { color: c.onGreen, fontSize: 14, fontWeight: '900' },
  ghost: { alignItems: 'center', paddingVertical: 10 },
  ghostText: { color: c.muted, fontSize: 12, fontWeight: '700' },
}));

export default function AuthScreen() {
  const s = useS();
  const { c, apiOnline, login, register, setRole } = useApp();
  const [mode, setMode] = useState('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const submit = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await login(email.trim(), password);
        if (!res.ok) {
          setError(res.error || 'Unable to sign in');
          return;
        }
        const targetRole = res.user?.role;
        if (targetRole === 'admin' || targetRole === 'rider' || targetRole === 'customer') {
          setRole(targetRole);
        } else {
          setRole('customer');
        }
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
        setNotice('Account created. Please sign in.');
        setMode('login');
        setPassword('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll={false} edges={['top', 'bottom']}>
      <View style={s.wrap}>
        <Logo />
        <View style={s.card}>
          <View style={s.header}>
            <Text style={s.title}>{mode === 'login' ? 'Sign in' : 'Create account'}</Text>
            <View style={s.chip}>
              <Text style={s.chipText}>{apiOnline ? 'API LIVE' : 'OFFLINE'}</Text>
            </View>
          </View>
          <Text style={s.sub}>{API_BASE_URL}</Text>

          <View style={s.tabs}>
            <Pressable
              style={[s.tab, mode === 'login' && s.tabOn]}
              onPress={() => { setMode('login'); setError(''); }}
            >
              <Text style={[s.tabText, mode === 'login' && s.tabTextOn]}>Sign in</Text>
            </Pressable>
            <Pressable
              style={[s.tab, mode === 'register' && s.tabOn]}
              onPress={() => { setMode('register'); setError(''); }}
            >
              <Text style={[s.tabText, mode === 'register' && s.tabTextOn]}>Register</Text>
            </Pressable>
          </View>

          {mode === 'register' && (
            <View>
              <Text style={s.label}>Full name</Text>
              <TextInput
                style={s.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder="Wanjiku Mwangi"
                placeholderTextColor={c.muted}
                autoCapitalize="words"
              />
            </View>
          )}

          <View>
            <Text style={s.label}>{mode === 'login' ? 'Email or Phone' : 'Email'}</Text>
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder={mode === 'login' ? 'you@example.com or 0712345678' : 'you@example.com'}
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              keyboardType={mode === 'login' ? 'default' : 'email-address'}
            />
          </View>

          {mode === 'register' && (
            <View>
              <Text style={s.label}>M-Pesa Phone (optional)</Text>
              <TextInput
                style={s.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="0712345678"
                placeholderTextColor={c.muted}
                keyboardType="phone-pad"
              />
            </View>
          )}

          <View>
            <Text style={s.label}>Password</Text>
            <TextInput
              style={s.input}
              value={password}
              onChangeText={setPassword}
              placeholder="At least 8 characters"
              placeholderTextColor={c.muted}
              secureTextEntry
            />
          </View>

          {!!error && <Text style={s.err}>{error}</Text>}
          {!!notice && <Text style={s.ok}>{notice}</Text>}

          <Pressable style={s.btn} onPress={submit} disabled={busy}>
            {busy ? (
              <ActivityIndicator color={c.onGreen} />
            ) : (
              <>
                <Text style={s.btnText}>{mode === 'login' ? 'Sign in' : 'Create account'}</Text>
                <Ionicons name="arrow-forward" size={16} color={c.onGreen} />
              </>
            )}
          </Pressable>

          <Pressable style={s.ghost} onPress={() => setRole('customer')}>
            <Text style={s.ghostText}>Continue shopping as Customer</Text>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}
