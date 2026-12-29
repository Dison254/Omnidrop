import React from 'react';
import { Alert, Text, View } from 'react-native';
import { useApp } from '../../store';
import { WEEK_EARNINGS } from '../../data';
import RiderHeader from '../../components/RiderHeader';
import { Card, PrimaryButton, Screen, makeStyles, money } from '../../components/ui';

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16, gap: 14 },
  balanceCard: { padding: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: c.muted, fontSize: 12, fontWeight: '600' },
  delta: { color: c.greenText, fontSize: 11, fontWeight: '800' },
  balance: { color: c.text, fontSize: 36, fontWeight: '900', marginVertical: 8 },
  chartCard: { padding: 14 },
  chartTitle: { color: c.text, fontSize: 13, fontWeight: '800' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 110, marginTop: 14, gap: 8 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  bar: { width: '100%', borderRadius: 6 },
  day: { color: c.muted, fontSize: 10, marginTop: 6, fontWeight: '700' },
  h: { color: c.text, fontSize: 18, fontWeight: '800', marginTop: 6 },
  doneRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14 },
  doneId: { color: c.text, fontSize: 12, fontWeight: '800' },
  doneRoute: { color: c.muted, fontSize: 10, marginTop: 3 },
  doneAmt: { color: c.greenText, fontSize: 16, fontWeight: '900' },
}));

export default function EarningsScreen() {
  const s = useS();
  const { c, balance, completed, cashOut } = useApp();
  const max = Math.max(...WEEK_EARNINGS.map((d) => d.v));

  const handleCash = () => {
    if (balance <= 0) return Alert.alert('Nothing to cash out', 'Your balance is $0.00.');
    Alert.alert('Cash out', `Transfer ${money(balance)} to Chase •••• 8810?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Confirm', onPress: cashOut },
    ]);
  };

  return (
    <Screen>
      <RiderHeader />
      <View style={s.pad}>
        <Card style={s.balanceCard}>
          <View style={s.rowBetween}>
            <Text style={s.label}>Weekly Balance</Text>
            <Text style={s.delta}>+12% vs last week</Text>
          </View>
          <Text style={s.balance}>{money(balance)}</Text>
          <PrimaryButton label={`Cash Out ${money(balance)}`} onPress={handleCash} />
        </Card>

        <Card style={s.chartCard}>
          <Text style={s.chartTitle}>This Week</Text>
          <View style={s.bars}>
            {WEEK_EARNINGS.map((d, i) => {
              const active = i >= 4;
              const color = i === WEEK_EARNINGS.length - 1 ? c.greenSoft : active ? c.green : c.border;
              return (
                <View key={i} style={s.barCol}>
                  <View style={[s.bar, { height: `${(d.v / max) * 100}%`, backgroundColor: color, opacity: active ? 1 : 0.9 }]} />
                  <Text style={s.day}>{d.d}</Text>
                </View>
              );
            })}
          </View>
        </Card>

        <Text style={s.h}>Completed Today</Text>
        {completed.map((o) => (
          <Card key={o.id} style={s.doneRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={s.doneId}>#{o.id}</Text>
              <Text style={s.doneRoute} numberOfLines={1}>{o.route}</Text>
            </View>
            <Text style={s.doneAmt}>+{money(o.pay)}</Text>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
