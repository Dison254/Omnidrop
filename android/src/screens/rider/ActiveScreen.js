import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../store';
import RiderHeader from '../../components/RiderHeader';
import { Card, PrimaryButton, Screen, makeStyles } from '../../components/ui';
import { radius } from '../../theme';

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16, gap: 12 },
  mapCard: { height: 150, overflow: 'hidden' },
  chip: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: c.bg, borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { color: c.text, fontSize: 11, fontWeight: '700' },
  orderCard: { padding: 14 },
  kicker: { color: c.greenText, fontSize: 10, fontWeight: '800' },
  customer: { color: c.text, fontSize: 20, fontWeight: '900', marginTop: 2 },
  circleBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.cardAlt, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' },
  circleBtnOn: { backgroundColor: c.green, borderColor: c.green },
  addr: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginTop: 14, backgroundColor: c.bg },
  addrTitle: { color: c.text, fontSize: 13, fontWeight: '800' },
  addrNote: { color: c.muted, fontSize: 10, marginTop: 2 },
  h: { color: c.muted, fontSize: 11, marginTop: 14, marginBottom: 8, fontWeight: '600' },
  pkgRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  pkgText: { color: c.text, fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', padding: 30, gap: 10 },
  emptyText: { color: c.muted, fontSize: 13, textAlign: 'center' },
}));

function RouteMap({ c }) {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 340 150" preserveAspectRatio="none">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <Line key={'v' + i} x1={i * 48} y1="0" x2={i * 48} y2="150" stroke={c.border} strokeWidth="1" />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <Line key={'h' + i} x1="0" y1={i * 50} x2="340" y2={i * 50} stroke={c.border} strokeWidth="1" />
      ))}
      <Polyline points="62,125 62,82 168,82 168,48 250,48" fill="none" stroke={c.green} strokeWidth="4" strokeLinejoin="round" />
      <Circle cx="62" cy="125" r="7" fill={c.green} />
      <Circle cx="250" cy="48" r="7" fill={c.green} stroke={c.bg} strokeWidth="2" />
    </Svg>
  );
}

export default function ActiveScreen({ navigation }) {
  const s = useS();
  const { c, delivery, completeDelivery } = useApp();
  const [checked, setChecked] = useState({});

  useEffect(() => setChecked({}), [delivery?.id]);

  if (!delivery) {
    return (
      <Screen>
        <RiderHeader />
        <View style={s.pad}>
          <Card style={s.empty}>
            <Ionicons name="checkmark-done-circle-outline" size={44} color={c.greenText} />
            <Text style={s.emptyText}>No active delivery. Accept a drop from the Dispatch tab.</Text>
            <PrimaryButton label="Go to Dispatch" onPress={() => navigation.navigate('Dispatch')} />
          </Card>
        </View>
      </Screen>
    );
  }

  const allChecked = delivery.contents.every((_, i) => checked[i]);

  const arrive = () => {
    if (!allChecked) {
      Alert.alert('Confirm package', 'Tick all package contents before marking as arrived.');
      return;
    }
    completeDelivery();
    Alert.alert('Delivery complete', 'Nice work! Earnings were added to your balance.', [
      { text: 'View earnings', onPress: () => navigation.navigate('Earnings') },
    ]);
  };

  return (
    <Screen>
      <RiderHeader />
      <View style={s.pad}>
        <Card style={s.mapCard}>
          <RouteMap c={c} />
          <View style={s.chip}>
            <Ionicons name="navigate-outline" size={12} color={c.greenText} />
            <Text style={s.chipText}>{delivery.distance.replace('·', '·')}</Text>
          </View>
        </Card>

        <Card style={s.orderCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View>
              <Text style={s.kicker}>ORDER #{delivery.id}</Text>
              <Text style={s.customer}>{delivery.customer}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable style={s.circleBtn} onPress={() => Alert.alert('Message', `Chat with ${delivery.customer}`)}>
                <Ionicons name="chatbox-ellipses-outline" size={17} color={c.text} />
              </Pressable>
              <Pressable style={[s.circleBtn, s.circleBtnOn]} onPress={() => Alert.alert('Calling', delivery.customer)}>
                <Ionicons name="call" size={17} color={c.onGreen} />
              </Pressable>
            </View>
          </View>

          <Card style={s.addr}>
            <Ionicons name="location-outline" size={20} color={c.greenText} />
            <View style={{ flex: 1 }}>
              <Text style={s.addrTitle}>{delivery.address}</Text>
              <Text style={s.addrNote}>Note: {delivery.note}</Text>
            </View>
          </Card>

          <Text style={s.h}>Package Contents (Sealed OEM)</Text>
          <Card style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: c.bg }}>
            {delivery.contents.map((line, i) => (
              <Pressable key={line} style={s.pkgRow} onPress={() => setChecked((p) => ({ ...p, [i]: !p[i] }))}>
                <Text style={s.pkgText}>{line}</Text>
                <Ionicons
                  name={checked[i] ? 'checkmark-circle' : 'checkmark-circle-outline'}
                  size={20}
                  color={checked[i] ? c.greenText : c.muted}
                />
              </Pressable>
            ))}
          </Card>

          <PrimaryButton label="Mark Arrived at Dropoff" onPress={arrive} style={{ marginTop: 16, opacity: allChecked ? 1 : 0.7 }} />
        </Card>
      </View>
    </Screen>
  );
}
