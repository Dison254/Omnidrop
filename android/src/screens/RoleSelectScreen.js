import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../store';
import { Logo, Screen, makeStyles } from '../components/ui';
import { radius } from '../theme';

const ROLES = [
  { key: 'customer', icon: 'bag-handle-outline', title: 'Customer', sub: 'Shop tech, track your express delivery' },
  { key: 'rider', icon: 'bicycle', title: 'Rider', sub: 'Accept drops, deliver and track earnings' },
  { key: 'admin', icon: 'speedometer-outline', title: 'Admin Ops', sub: 'Live order queue, riders and stock' },
];

const useS = makeStyles((c) => ({
  wrap: { flex: 1, padding: 20, justifyContent: 'center', gap: 14 },
  title: { color: c.text, fontSize: 30, fontWeight: '900', marginTop: 22 },
  accent: { color: c.greenText },
  sub: { color: c.muted, fontSize: 13, marginBottom: 14 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: c.card, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border },
  icon: { width: 46, height: 46, borderRadius: 23, backgroundColor: c.cardAlt, borderWidth: 1, borderColor: c.green, alignItems: 'center', justifyContent: 'center' },
  cTitle: { color: c.text, fontSize: 16, fontWeight: '800' },
  cSub: { color: c.muted, fontSize: 11, marginTop: 2 },
  themeBtn: { alignSelf: 'center', marginTop: 10, flexDirection: 'row', gap: 6, alignItems: 'center', padding: 10 },
  themeText: { color: c.muted, fontSize: 12, fontWeight: '700' },
}));

export default function RoleSelectScreen() {
  const s = useS();
  const { c, setRole, mode, toggleMode } = useApp();
  return (
    <Screen scroll={false} edges={['top', 'bottom']}>
      <View style={s.wrap}>
        <Logo />
        <Text style={s.title}>Tech gear, <Text style={s.accent}>delivered.</Text></Text>
        <Text style={s.sub}>Choose how you want to explore the VoltCart demo.</Text>
        {ROLES.map((r) => (
          <Pressable key={r.key} style={s.card} onPress={() => setRole(r.key)}>
            <View style={s.icon}><Ionicons name={r.icon} size={22} color={c.greenText} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.cTitle}>{r.title}</Text>
              <Text style={s.cSub}>{r.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.text} />
          </Pressable>
        ))}
        <Pressable style={s.themeBtn} onPress={toggleMode}>
          <Ionicons name={mode === 'dark' ? 'sunny-outline' : 'moon-outline'} size={16} color={c.muted} />
          <Text style={s.themeText}>Switch to {mode === 'dark' ? 'light' : 'dark'} theme</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
