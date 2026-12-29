import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../store';
import { AppHeader, Avatar, Card, ProductImage, Screen, makeStyles, money } from '../../components/ui';
import { radius } from '../../theme';

const STEPS = ['Packed', 'In Transit', 'Delivered'];

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 },
  title: { color: c.text, fontSize: 26, fontWeight: '900' },
  orderId: { color: c.greenText, fontSize: 11, fontWeight: '800', marginBottom: 6 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: c.cardAlt, borderWidth: 1, borderColor: c.green, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { color: c.greenText, fontSize: 11, fontWeight: '800' },
  eta: { color: c.greenText, fontSize: 16, fontWeight: '900' },
  steps: { flexDirection: 'row', gap: 6, marginTop: 14 },
  stepCol: { flex: 1 },
  stepBar: { height: 5, borderRadius: 3, backgroundColor: c.border },
  stepBarOn: { backgroundColor: c.greenSoft },
  stepLabel: { color: c.muted, fontSize: 10, marginTop: 5, fontWeight: '600' },
  stepLabelOn: { color: c.text },
  courier: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginTop: 14, backgroundColor: c.bg },
  courierName: { color: c.text, fontSize: 13, fontWeight: '800' },
  courierSub: { color: c.muted, fontSize: 10, marginTop: 2 },
  call: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  h: { color: c.text, fontSize: 16, fontWeight: '800', marginTop: 22, marginBottom: 10 },
  past: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, marginBottom: 10 },
  pastTitle: { color: c.text, fontSize: 13, fontWeight: '800' },
  pastMeta: { color: c.muted, fontSize: 10, marginTop: 2 },
  pastTotal: { color: c.text, fontSize: 14, fontWeight: '800' },
  hint: { color: c.muted, fontSize: 10, textAlign: 'center', marginTop: 8 },
}));

export default function OrdersScreen() {
  const s = useS();
  const { c, activeOrder, pastOrders, advanceOrder } = useApp();

  return (
    <Screen>
      <AppHeader />
      <View style={s.pad}>
        <View style={s.titleRow}>
          <Text style={s.title}>Orders</Text>
          {activeOrder ? <Text style={s.orderId}>#{activeOrder.id}</Text> : null}
        </View>

        {activeOrder ? (
          <Pressable onPress={advanceOrder}>
            <Card style={{ padding: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={s.status}>
                  <Ionicons name={activeOrder.step === 2 ? 'checkmark-circle' : 'bicycle'} size={13} color={c.greenText} />
                  <Text style={s.statusText}>{activeOrder.status}</Text>
                </View>
                <Text style={s.eta}>{activeOrder.step === 2 ? 'Arrived' : `ETA ${activeOrder.eta} mins`}</Text>
              </View>

              <View style={s.steps}>
                {STEPS.map((label, i) => (
                  <View key={label} style={s.stepCol}>
                    <View style={[s.stepBar, i <= activeOrder.step && s.stepBarOn]} />
                    <Text style={[s.stepLabel, i <= activeOrder.step && s.stepLabelOn]}>{label}</Text>
                  </View>
                ))}
              </View>

              <Card style={s.courier}>
                <Avatar uri={activeOrder.courier.avatar} initials="MV" size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={s.courierName}>{activeOrder.courier.name}</Text>
                  <Text style={s.courierSub}>{activeOrder.courier.rating} ★ · {activeOrder.courier.vehicle}</Text>
                </View>
                <Pressable style={s.call} onPress={() => Alert.alert('Calling rider', activeOrder.courier.name)}>
                  <Ionicons name="call" size={18} color={c.onGreen} />
                </Pressable>
              </Card>
            </Card>
            <Text style={s.hint}>Tip: tap the tracker to simulate the delivery progressing.</Text>
          </Pressable>
        ) : null}

        <Text style={s.h}>Past Orders</Text>
        {pastOrders.map((o) => (
          <Card key={o.id} style={s.past}>
            <ProductImage uri={o.img} style={{ width: 42, height: 42, borderRadius: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={s.pastTitle}>{o.title}</Text>
              <Text style={s.pastMeta}>{o.meta}</Text>
            </View>
            <Text style={s.pastTotal}>{money(o.total)}</Text>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
