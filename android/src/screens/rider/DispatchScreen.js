import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../store';
import RiderHeader from '../../components/RiderHeader';
import { Card, Screen, makeStyles, money } from '../../components/ui';
import { radius } from '../../theme';

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, padding: 12 },
  statLabel: { color: c.muted, fontSize: 11, fontWeight: '600' },
  statVal: { color: c.text, fontSize: 20, fontWeight: '900', marginTop: 6 },
  h: { color: c.text, fontSize: 18, fontWeight: '800' },
  hRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 10 },
  expires: { color: c.greenText, fontSize: 11, fontWeight: '800' },
  incoming: { padding: 14, borderColor: c.green },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderMeta: { color: c.muted, fontSize: 11, fontWeight: '700' },
  pay: { color: c.greenText, fontSize: 18, fontWeight: '900' },
  stop: { flexDirection: 'row', gap: 10, marginTop: 14, alignItems: 'flex-start' },
  stopTitle: { color: c.text, fontSize: 14, fontWeight: '800' },
  stopSub: { color: c.muted, fontSize: 10, marginTop: 2 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  decline: { flex: 1, paddingVertical: 13, borderRadius: radius.pill, backgroundColor: c.cardAlt, borderWidth: 1, borderColor: c.border, alignItems: 'center' },
  declineText: { color: c.text, fontWeight: '800' },
  accept: { flex: 1, paddingVertical: 13, borderRadius: radius.pill, backgroundColor: c.green, alignItems: 'center' },
  acceptText: { color: c.onGreen, fontWeight: '800' },
  queue: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  queueIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' },
  empty: { color: c.muted, textAlign: 'center', padding: 20, fontSize: 12 },
}));

export default function DispatchScreen({ navigation }) {
  const s = useS();
  const { c, stats, incoming, acceptDrop, declineDrop, online } = useApp();
  const [secs, setSecs] = useState(42);

  useEffect(() => {
    if (!incoming) return;
    setSecs(42);
    const t = setInterval(() => setSecs((v) => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [incoming]);

  useEffect(() => {
    if (incoming && secs === 0) declineDrop();
  }, [secs, incoming, declineDrop]);

  const accept = () => {
    if (acceptDrop()) navigation.navigate('Active');
    else Alert.alert('Finish current delivery', 'Mark your active order as arrived before accepting another drop.');
  };

  const timer = `00:${String(secs).padStart(2, '0')}`;

  return (
    <Screen>
      <RiderHeader />
      <View style={s.pad}>
        <View style={s.stats}>
          <Card style={s.stat}><Text style={s.statLabel}>Deliveries</Text><Text style={s.statVal}>{stats.deliveries}</Text></Card>
          <Card style={s.stat}><Text style={s.statLabel}>Earnings</Text><Text style={[s.statVal, { color: c.greenText }]}>{money(stats.earnings)}</Text></Card>
          <Card style={s.stat}><Text style={s.statLabel}>Rating</Text><Text style={s.statVal}>4.96 ★</Text></Card>
        </View>

        <View style={s.hRow}>
          <Text style={s.h}>Incoming Dispatch</Text>
          {incoming && online ? <Text style={s.expires}>Expires {timer}</Text> : null}
        </View>

        {!online ? (
          <Card><Text style={s.empty}>You're offline. Go online to receive dispatches.</Text></Card>
        ) : incoming ? (
          <Card style={s.incoming}>
            <View style={s.topRow}>
              <Text style={s.orderMeta}>#{incoming.id} · {incoming.items} items</Text>
              <Text style={s.pay}>{money(incoming.pay)}</Text>
            </View>
            <View style={s.stop}>
              <Ionicons name="storefront-outline" size={18} color={c.greenText} />
              <View>
                <Text style={s.stopTitle}>{incoming.pickup}</Text>
                <Text style={s.stopSub}>Pickup · {incoming.pickupDist}</Text>
              </View>
            </View>
            <View style={s.stop}>
              <Ionicons name="location-outline" size={18} color={c.greenText} />
              <View>
                <Text style={s.stopTitle}>{incoming.dropoff}</Text>
                <Text style={s.stopSub}>Dropoff · {incoming.dropoffMeta}</Text>
              </View>
            </View>
            <View style={s.btnRow}>
              <Pressable style={s.decline} onPress={declineDrop}><Text style={s.declineText}>Decline</Text></Pressable>
              <Pressable style={s.accept} onPress={accept}><Text style={s.acceptText}>Accept Drop</Text></Pressable>
            </View>
          </Card>
        ) : (
          <Card><Text style={s.empty}>No incoming dispatch right now. Hang tight!</Text></Card>
        )}

        <Text style={[s.h, { marginTop: 22, marginBottom: 10 }]}>Nearby Queue</Text>
        <Card style={s.queue}>
          <View style={s.queueIcon}><Ionicons name="file-tray-stacked-outline" size={20} color={c.text} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.stopTitle}>Midtown Hub → 405 Pine St</Text>
            <Text style={s.stopSub}>1× AeroBook M3 · 3.1 km</Text>
          </View>
          <Text style={[s.pay, { fontSize: 15, color: c.text }]}>$18.00</Text>
        </Card>
      </View>
    </Screen>
  );
}
