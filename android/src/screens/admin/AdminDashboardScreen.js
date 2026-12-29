import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../store';
import { ADMIN_ORDERS, ADMIN_RIDERS, LOW_STOCK, PRODUCTS, WEEK_EARNINGS } from '../../data';
import { Avatar, Card, Logo, ProductImage, makeStyles, money } from '../../components/ui';
import { radius } from '../../theme';

const NAV = [
  { key: 'Overview', icon: 'grid' },
  { key: 'Orders', icon: 'document-text-outline', badge: '24' },
  { key: 'Inventory', icon: 'file-tray-stacked-outline' },
  { key: 'Riders', icon: 'bicycle' },
  { key: 'Analytics', icon: 'stats-chart-outline' },
];
const FILTERS = ['All', 'In Transit', 'Ready', 'Pending'];

const useS = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg, flexDirection: 'row' },
  sidebar: { width: 190, borderRightWidth: 1, borderRightColor: c.border, backgroundColor: c.tabBg, padding: 14 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 22 },
  logoSub: { color: c.muted, fontSize: 10 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10, marginBottom: 4 },
  navItemOn: { backgroundColor: c.card },
  navText: { color: c.muted, fontSize: 13, fontWeight: '700', flex: 1 },
  navTextOn: { color: c.text },
  navBadge: { backgroundColor: c.green, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  navBadgeText: { color: c.onGreen, fontSize: 10, fontWeight: '800' },
  main: { padding: 16, gap: 14 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  title: { color: c.text, fontSize: 26, fontWeight: '900' },
  hubs: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  hubDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.green },
  hubText: { color: c.greenText, fontSize: 11, fontWeight: '700' },
  dispatchBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.green, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 10 },
  dispatchText: { color: c.onGreen, fontWeight: '800', fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.input, borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, paddingHorizontal: 12, height: 40 },
  searchInput: { flex: 1, color: c.text, fontSize: 12 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: { padding: 14, flexGrow: 1, minWidth: 150 },
  kpiTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kpiLabel: { color: c.muted, fontSize: 11, fontWeight: '600' },
  kpiVal: { color: c.text, fontSize: 26, fontWeight: '900', marginTop: 6 },
  kpiNote: { color: c.greenText, fontSize: 11, fontWeight: '700' },
  kpiSub: { color: c.muted, fontSize: 10, marginTop: 2 },
  panel: { padding: 14 },
  panelTitle: { color: c.text, fontSize: 16, fontWeight: '800' },
  pills: { flexDirection: 'row', backgroundColor: c.bg, borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, padding: 3 },
  pill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill },
  pillOn: { backgroundColor: c.green },
  pillText: { color: c.text, fontSize: 11, fontWeight: '700' },
  pillTextOn: { color: c.onGreen },
  th: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border, marginTop: 10 },
  thText: { color: c.muted, fontSize: 10, fontWeight: '700' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border },
  trCard: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border, gap: 6 },
  oid: { color: c.greenText, fontSize: 11, fontWeight: '800' },
  cust: { color: c.text, fontSize: 12, fontWeight: '800' },
  cell: { color: c.text, fontSize: 11, fontWeight: '600' },
  cellMuted: { color: c.muted, fontSize: 11 },
  status: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, borderWidth: 1 },
  statusText: { fontSize: 10, fontWeight: '800' },
  action: { color: c.greenText, fontSize: 12, fontWeight: '800' },
  assign: { backgroundColor: c.green, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5, alignSelf: 'flex-start' },
  assignText: { color: c.onGreen, fontSize: 11, fontWeight: '800' },
  riderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginTop: 10 },
  riderName: { color: c.text, fontSize: 12, fontWeight: '800' },
  riderNote: { color: c.muted, fontSize: 10, marginTop: 2 },
  stockLeft: { color: c.danger, fontSize: 11, fontWeight: '800' },
  mobileNav: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  mChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  mChipOn: { backgroundColor: c.green, borderColor: c.green },
  mChipText: { color: c.text, fontSize: 12, fontWeight: '700' },
  mChipTextOn: { color: c.onGreen },
  me: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 'auto', padding: 10, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.card },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 140, marginTop: 14 },
}));

const statusStyle = (c, st) => {
  if (st === 'In Transit') return { bg: c.green, fg: c.onGreen, bd: c.green };
  if (st === 'Pending') return { bg: c.cardAlt, fg: c.text, bd: c.border };
  if (st === 'Ready') return { bg: c.cardAlt, fg: c.text, bd: c.border };
  return { bg: 'transparent', fg: c.text, bd: c.border };
};

function StatusPill({ status }) {
  const s = useS();
  const { c } = useApp();
  const st = statusStyle(c, status);
  return (
    <View style={[s.status, { backgroundColor: st.bg, borderColor: st.bd }]}>
      <Text style={[s.statusText, { color: st.fg }]}>{status}</Text>
    </View>
  );
}

export default function AdminDashboardScreen() {
  const s = useS();
  const { c, setRole, toggleMode, mode } = useApp();
  const { width } = useWindowDimensions();
  const wide = width >= 760;

  const [section, setSection] = useState('Overview');
  const [filter, setFilter] = useState('All');
  const [orders, setOrders] = useState(ADMIN_ORDERS);
  const [q, setQ] = useState('');

  const assign = (id) =>
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, rider: 'Elena Rostova', status: 'Ready' } : o))
    );

  const act = (o) => {
    if (o.status === 'Pending') return assign(o.id);
    Alert.alert(`Order #${o.id}`, `${o.customer} · ${o.items}\nRider: ${o.rider || '—'}\nStatus: ${o.status}`);
  };

  const newDispatch = () => {
    const pending = orders.find((o) => o.status === 'Pending');
    if (pending) {
      assign(pending.id);
      Alert.alert('Dispatched', `#${pending.id} was assigned to Elena Rostova.`);
    } else Alert.alert('New Dispatch', 'No pending orders to dispatch.');
  };

  const query = q.trim().toLowerCase();
  const list = orders
    .filter((o) => filter === 'All' || o.status === filter)
    .filter((o) => !query || `${o.id} ${o.customer} ${o.rider || ''} ${o.items}`.toLowerCase().includes(query));

  const kpis = [
    { label: 'Today\'s Revenue', val: '$18,420', note: '+14.2%', icon: 'cash-outline' },
    { label: 'Active Deliveries', val: '24', sub: '18 transit · 6 pickup', icon: 'bicycle' },
    { label: 'Avg Delivery Time', val: '18.4m', sub: 'Target ≤ 25m', icon: 'timer-outline' },
    { label: 'Online Riders', val: '16 / 20', sub: '80% active', icon: 'people-outline' },
  ];

  /* ---------- sections ---------- */
  const Orders = (
    <Card style={s.panel}>
      <View style={[s.topRow, { alignItems: 'center' }]}>
        <Text style={s.panelTitle}>Live Order Queue</Text>
        <View style={s.pills}>
          {FILTERS.map((f) => (
            <Pressable key={f} onPress={() => setFilter(f)} style={[s.pill, filter === f && s.pillOn]}>
              <Text style={[s.pillText, filter === f && s.pillTextOn]}>{f}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {wide ? (
        <View style={s.th}>
          {[['Order', 1], ['Customer', 1.3], ['Items', 1.6], ['Rider', 1.2], ['Status', 1.1], ['Total', 1], ['Action', 0.9]].map(([t, f]) => (
            <Text key={t} style={[s.thText, { flex: f }]}>{t}</Text>
          ))}
        </View>
      ) : (
        <View style={{ height: 8 }} />
      )}

      {list.map((o) =>
        wide ? (
          <View key={o.id} style={s.tr}>
            <Text style={[s.oid, { flex: 1 }]}>#{o.id}</Text>
            <Text style={[s.cust, { flex: 1.3 }]}>{o.customer}</Text>
            <Text style={[s.cellMuted, { flex: 1.6 }]}>{o.items}</Text>
            <Text style={[s.cell, { flex: 1.2 }]}>{o.rider || 'Unassigned'}</Text>
            <View style={{ flex: 1.1 }}><StatusPill status={o.status} /></View>
            <Text style={[s.cust, { flex: 1 }]}>{money(o.total)}</Text>
            <View style={{ flex: 0.9 }}>
              {o.status === 'Pending' ? (
                <Pressable style={s.assign} onPress={() => assign(o.id)}><Text style={s.assignText}>Assign</Text></Pressable>
              ) : (
                <Pressable onPress={() => act(o)}><Text style={s.action}>{o.status === 'In Transit' ? 'Track' : 'View'}</Text></Pressable>
              )}
            </View>
          </View>
        ) : (
          <View key={o.id} style={s.trCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={s.oid}>#{o.id}</Text>
              <Text style={s.cust}>{money(o.total)}</Text>
            </View>
            <Text style={s.cust}>{o.customer}</Text>
            <Text style={s.cellMuted}>{o.items} · {o.rider || 'Unassigned'}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <StatusPill status={o.status} />
              {o.status === 'Pending' ? (
                <Pressable style={s.assign} onPress={() => assign(o.id)}><Text style={s.assignText}>Assign</Text></Pressable>
              ) : (
                <Pressable onPress={() => act(o)}><Text style={s.action}>{o.status === 'In Transit' ? 'Track' : 'View'}</Text></Pressable>
              )}
            </View>
          </View>
        )
      )}
      {list.length === 0 ? <Text style={[s.cellMuted, { textAlign: 'center', padding: 20 }]}>No orders found.</Text> : null}
    </Card>
  );

  const Riders = (
    <Card style={s.panel}>
      <View style={s.topRow}>
        <Text style={s.panelTitle}>Active Riders</Text>
        <Text style={s.hubText}>16 Online</Text>
      </View>
      {ADMIN_RIDERS.map((r) => (
        <Card key={r.name} style={s.riderRow}>
          <Avatar uri={r.avatar} initials={r.initials} size={34} />
          <View style={{ flex: 1 }}>
            <Text style={s.riderName}>{r.name}</Text>
            <Text style={s.riderNote}>{r.note}</Text>
          </View>
          <Text style={s.hubText}>{r.rating.toFixed(2)} ★</Text>
        </Card>
      ))}
    </Card>
  );

  const Stock = (
    <Card style={s.panel}>
      <View style={s.topRow}>
        <Text style={s.panelTitle}>Low Stock Alerts</Text>
        <Text style={s.stockLeft}>3 SKUs</Text>
      </View>
      {LOW_STOCK.map((p) => (
        <Card key={p.name} style={s.riderRow}>
          <ProductImage uri={p.img} style={{ width: 36, height: 36, borderRadius: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={s.riderName}>{p.name}</Text>
            <Text style={s.riderNote}>{p.hub}</Text>
          </View>
          <Text style={s.stockLeft}>{p.left} left</Text>
        </Card>
      ))}
    </Card>
  );

  const Inventory = (
    <Card style={s.panel}>
      <Text style={s.panelTitle}>Inventory</Text>
      {PRODUCTS.map((p, i) => (
        <Card key={p.id} style={s.riderRow}>
          <ProductImage uri={p.img} style={{ width: 36, height: 36, borderRadius: 10 }} />
          <View style={{ flex: 1 }}>
            <Text style={s.riderName}>{p.name}</Text>
            <Text style={s.riderNote}>{p.cat} · {money(p.price, 0)}</Text>
          </View>
          <Text style={[s.hubText, { color: [4, 3, 7].includes(LOW_STOCK.find((l) => l.name === p.name)?.left) ? c.danger : c.greenText }]}>
            {LOW_STOCK.find((l) => l.name === p.name)?.left ?? 20 + i * 6} in stock
          </Text>
        </Card>
      ))}
    </Card>
  );

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const maxV = Math.max(...WEEK_EARNINGS.map((d) => d.v));
  const Analytics = (
    <Card style={s.panel}>
      <Text style={s.panelTitle}>Revenue — last 7 days</Text>
      <View style={s.bars}>
        {WEEK_EARNINGS.map((d, i) => (
          <View key={i} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' }}>
            <View style={{ width: '100%', height: `${(d.v / maxV) * 100}%`, backgroundColor: i >= 4 ? c.green : c.border, borderRadius: 6 }} />
            <Text style={[s.riderNote, { marginTop: 6 }]}>{days[i]}</Text>
          </View>
        ))}
      </View>
    </Card>
  );

  const content = (
    <ScrollView contentContainerStyle={s.main} showsVerticalScrollIndicator={false}>
      <View style={s.topRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Text style={s.title}>{section === 'Overview' ? 'Operations Overview' : section}</Text>
          <View style={s.hubs}><View style={s.hubDot} /><Text style={s.hubText}>3 Hubs Active</Text></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Pressable onPress={toggleMode} style={[s.hubs, { padding: 9 }]}>
            <Ionicons name={mode === 'dark' ? 'sunny-outline' : 'moon-outline'} size={16} color={c.text} />
          </Pressable>
          <Pressable style={s.dispatchBtn} onPress={newDispatch}>
            <Ionicons name="add" size={16} color={c.onGreen} />
            <Text style={s.dispatchText}>New Dispatch</Text>
          </Pressable>
        </View>
      </View>

      <View style={s.search}>
        <Ionicons name="search" size={14} color={c.muted} />
        <TextInput style={s.searchInput} placeholder="Search orders or riders..." placeholderTextColor={c.muted} value={q} onChangeText={setQ} />
      </View>

      {section === 'Overview' && (
        <>
          <View style={s.kpis}>
            {kpis.map((k) => (
              <Card key={k.label} style={s.kpi}>
                <View style={s.kpiTop}>
                  <Text style={s.kpiLabel}>{k.label}</Text>
                  <Ionicons name={k.icon} size={16} color={c.greenText} />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                  <Text style={s.kpiVal}>{k.val}</Text>
                  {k.note ? <Text style={s.kpiNote}>{k.note}</Text> : null}
                </View>
                {k.sub ? <Text style={s.kpiSub}>{k.sub}</Text> : null}
              </Card>
            ))}
          </View>
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14, alignItems: 'flex-start' }}>
            <View style={{ flex: wide ? 2 : undefined, width: wide ? undefined : '100%' }}>{Orders}</View>
            <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%', gap: 14 }}>
              {Riders}
              {Stock}
            </View>
          </View>
        </>
      )}
      {section === 'Orders' && Orders}
      {section === 'Inventory' && Inventory}
      {section === 'Riders' && Riders}
      {section === 'Analytics' && Analytics}
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'bottom']}>
      {wide ? (
        <View style={s.root}>
          <View style={s.sidebar}>
            <View style={s.logoRow}>
              <Logo />
            </View>
            <Text style={[s.logoSub, { marginTop: -16, marginBottom: 18, marginLeft: 38 }]}>Admin Ops</Text>
            {NAV.map((n) => (
              <Pressable key={n.key} onPress={() => setSection(n.key)} style={[s.navItem, section === n.key && s.navItemOn]}>
                <Ionicons name={n.icon} size={16} color={section === n.key ? c.greenText : c.muted} />
                <Text style={[s.navText, section === n.key && s.navTextOn]}>{n.key}</Text>
                {n.badge ? <View style={s.navBadge}><Text style={s.navBadgeText}>{n.badge}</Text></View> : null}
              </Pressable>
            ))}
            <Pressable style={s.me} onPress={() => setRole(null)}>
              <Avatar initials="EV" size={30} />
              <View style={{ flex: 1 }}>
                <Text style={s.riderName}>Elena Vance</Text>
                <Text style={s.riderNote}>Switch role</Text>
              </View>
              <Ionicons name="log-out-outline" size={16} color={c.muted} />
            </Pressable>
          </View>
          <View style={{ flex: 1 }}>{content}</View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={[s.topRow, { paddingHorizontal: 16, paddingTop: 10 }]}>
            <Logo />
            <Pressable onPress={() => setRole(null)} style={s.hubs}>
              <Ionicons name="log-out-outline" size={14} color={c.text} />
              <Text style={[s.hubText, { color: c.text }]}>Switch role</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.mobileNav} style={{ flexGrow: 0 }}>
            {NAV.map((n) => (
              <Pressable key={n.key} onPress={() => setSection(n.key)} style={[s.mChip, section === n.key && s.mChipOn]}>
                <Ionicons name={n.icon} size={14} color={section === n.key ? c.onGreen : c.text} />
                <Text style={[s.mChipText, section === n.key && s.mChipTextOn]}>{n.key}</Text>
              </Pressable>
            ))}
          </ScrollView>
          {content}
        </View>
      )}
    </SafeAreaView>
  );
}
