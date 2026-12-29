import React from 'react';
import { Text, View } from 'react-native';
import { useApp } from '../store';
import { COURIER } from '../data';
import { Avatar, RoundButton, makeStyles } from './ui';
import { radius } from '../theme';
import { Pressable } from 'react-native';

const useS = makeStyles((c) => ({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  name: { color: c.text, fontSize: 14, fontWeight: '800' },
  id: { color: c.muted, fontSize: 10, marginTop: 1 },
  online: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: c.green },
  offline: { backgroundColor: c.cardAlt, borderWidth: 1, borderColor: c.border },
  dot: { width: 6, height: 6, borderRadius: 3 },
  onlineText: { fontSize: 11, fontWeight: '800' },
}));

export default function RiderHeader() {
  const s = useS();
  const { c, online, setOnline } = useApp();
  return (
    <View style={s.row}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Avatar uri={COURIER.avatar} initials="MV" size={42} />
        <View>
          <Text style={s.name}>{COURIER.name}</Text>
          <Text style={s.id}>{COURIER.id}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => setOnline(!online)} style={[s.online, !online && s.offline]}>
          <View style={[s.dot, { backgroundColor: online ? c.onGreen : c.muted }]} />
          <Text style={[s.onlineText, { color: online ? c.onGreen : c.muted }]}>{online ? 'Online' : 'Offline'}</Text>
        </Pressable>
        <RoundButton icon="notifications-outline" badge="2" />
      </View>
    </View>
  );
}
