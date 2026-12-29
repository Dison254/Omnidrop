import React from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useApp } from '../../store';
import { AppHeader, Card, Row, Screen, makeStyles } from '../../components/ui';
import { radius } from '../../theme';

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16, gap: 10 },
  profile: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 14 },
  avatar: { width: 54, height: 54, borderRadius: 27, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: c.onGreen, fontWeight: '900', fontSize: 18 },
  name: { color: c.text, fontSize: 18, fontWeight: '900' },
  email: { color: c.muted, fontSize: 11, marginTop: 2 },
  volt: { borderWidth: 1, borderColor: c.green, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  voltText: { color: c.greenText, fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  signOut: { marginTop: 24, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, paddingVertical: 15, alignItems: 'center' },
  signOutText: { color: c.danger, fontWeight: '800', fontSize: 14 },
  signIn: { marginTop: 24, borderRadius: radius.pill, backgroundColor: c.green, paddingVertical: 15, alignItems: 'center' },
  signInText: { color: c.onGreen, fontWeight: '900', fontSize: 14 },
}));

export default function AccountScreen() {
  const s = useS();
  const { authUser, setRole, logout } = useApp();
  const soon = (t) => () => Alert.alert(t, 'Coming soon in the next release.');
  const initials = authUser ? authUser.full_name.slice(0, 2).toUpperCase() : 'SD';

  return (
    <Screen>
      <AppHeader />
      <View style={s.pad}>
        <Card style={s.profile}>
          <View style={s.avatar}><Text style={s.avatarText}>{initials}</Text></View>
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{authUser ? authUser.full_name : 'Guest Customer'}</Text>
            <Text style={s.email}>
              {authUser ? authUser.email : 'Sign in to sync cart, orders & M-Pesa'}
            </Text>
          </View>
          <View style={s.volt}><Text style={s.voltText}>{authUser ? authUser.role : 'guest'}</Text></View>
        </Card>

        {authUser?.role === 'admin' && (
          <Row icon="speedometer-outline" title="Admin Dashboard" sub="Orders, riders & stock" onPress={() => setRole('admin')} />
        )}
        {authUser?.role === 'rider' && (
          <Row icon="bicycle" title="Rider Dispatch" sub="Deliveries & earnings" onPress={() => setRole('rider')} />
        )}

        <Row icon="location-outline" title="Saved Addresses" sub="Chuka Town · Free delivery zone" onPress={soon('Saved Addresses')} />
        <Row icon="card-outline" title="Payment Methods" sub="M-Pesa STK Push · Cash on Delivery" onPress={soon('Payment Methods')} />
        <Row icon="shield-checkmark-outline" title="Device Warranties" sub="Active OEM & store plans" onPress={soon('Device Warranties')} />
        <Row icon="headset-outline" title="Customer Support" sub="In-app chat, phone & WhatsApp" onPress={soon('Customer Support')} />

        {authUser ? (
          <Pressable style={s.signOut} onPress={logout}>
            <Text style={s.signOutText}>Sign Out</Text>
          </Pressable>
        ) : (
          <Pressable style={s.signIn} onPress={() => setRole('auth')}>
            <Text style={s.signInText}>Sign In / Register</Text>
          </Pressable>
        )}
      </View>
    </Screen>
  );
}
