import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../store';
import RiderHeader from '../../components/RiderHeader';
import { Card, Row, Screen, makeStyles } from '../../components/ui';
import { radius } from '../../theme';

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16, gap: 10 },
  head: { padding: 14 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: c.text, fontSize: 18, fontWeight: '900' },
  drops: { color: c.text, fontSize: 11, fontWeight: '800', borderWidth: 1, borderColor: c.border, backgroundColor: c.cardAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  bike: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginTop: 12, backgroundColor: c.bg },
  bikeIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: c.cardAlt, alignItems: 'center', justifyContent: 'center' },
  bikeName: { color: c.text, fontSize: 13, fontWeight: '800' },
  bikeSub: { color: c.muted, fontSize: 10, marginTop: 2 },
  signOut: { marginTop: 24, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingVertical: 15, alignItems: 'center' },
  signOutText: { color: c.danger, fontWeight: '800', fontSize: 14 },
}));

export default function RiderProfileScreen() {
  const s = useS();
  const { c, setRole } = useApp();
  const soon = (t) => () => Alert.alert(t, 'This section is a placeholder in the demo.');

  return (
    <Screen>
      <RiderHeader />
      <View style={s.pad}>
        <Card style={s.head}>
          <View style={s.headRow}>
            <Text style={s.title}>Courier Profile</Text>
            <Text style={s.drops}>1,240 Drops</Text>
          </View>
          <Card style={s.bike}>
            <View style={s.bikeIcon}><Ionicons name="bicycle" size={20} color={c.text} /></View>
            <View>
              <Text style={s.bikeName}>NIU NQi GT E-Bike</Text>
              <Text style={s.bikeSub}>Insulated Tech Case · Verified</Text>
            </View>
          </Card>
        </Card>

        <Row icon="business-outline" title="Payout Account" sub="Chase •••• 8810" onPress={soon('Payout Account')} />
        <Row icon="map-outline" title="Delivery Zone" sub="Downtown & Midtown Hubs" onPress={soon('Delivery Zone')} />
        <Row icon="shield-outline" title="Rider Safety & SOS" sub="Emergency dispatch line" onPress={soon('Rider Safety & SOS')} />

        <Pressable style={s.signOut} onPress={() => setRole(null)}>
          <Text style={s.signOutText}>Sign Out</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
