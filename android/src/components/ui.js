import React, { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useApp } from '../store';
import { radius } from '../theme';

/** Build a theme-aware StyleSheet hook. */
export const makeStyles = (factory) => () => {
  const { c } = useApp();
  return useMemo(() => StyleSheet.create(factory(c)), [c]);
};

export const money = (n, decimals = 2) =>
  '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const useS = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  roundBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  logoWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoBox: { width: 30, height: 30, borderRadius: 10, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: c.text, fontSize: 18, fontWeight: '800' },
  bellBadge: { position: 'absolute', top: -2, right: -2, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  bellBadgeText: { color: c.onGreen, fontSize: 9, fontWeight: '800' },
  card: { backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  badge: { alignSelf: 'flex-start', backgroundColor: c.green, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { color: c.onGreen, fontSize: 10, fontWeight: '800' },
  imgFallback: { backgroundColor: c.imgBg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  primaryBtn: { backgroundColor: c.green, borderRadius: radius.pill, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  primaryBtnText: { color: c.onGreen, fontWeight: '800', fontSize: 15 },
  ghostBtn: { borderRadius: radius.pill, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  ghostBtnText: { color: c.text, fontWeight: '700', fontSize: 15 },
  plus: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: c.input, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, paddingLeft: 14, paddingRight: 6, height: 50, gap: 10 },
  searchInput: { flex: 1, color: c.text, fontSize: 13 },
  searchBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  pCard: { flex: 1, backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: 8 },
  pName: { color: c.text, fontSize: 13, fontWeight: '800', marginTop: 10 },
  pSub: { color: c.muted, fontSize: 10, marginTop: 2 },
  pPriceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  pPrice: { color: c.text, fontSize: 17, fontWeight: '800' },
  pOld: { color: c.muted, fontSize: 10, textDecorationLine: 'line-through', fontWeight: '400' },
  sectionTitle: { color: c.text, fontSize: 18, fontWeight: '800' },
  sectionLink: { color: c.greenText, fontSize: 12, fontWeight: '700' },
}));

export function Screen({ children, scroll = true, footer, contentStyle, edges = ['top'] }) {
  const s = useS();
  return (
    <SafeAreaView style={s.screen} edges={edges}>
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[{ paddingBottom: 24 }, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

export function RoundButton({ icon, onPress, badge, color }) {
  const s = useS();
  const { c } = useApp();
  return (
    <Pressable onPress={onPress} style={s.roundBtn} hitSlop={6}>
      <Ionicons name={icon} size={20} color={color || c.text} />
      {badge ? (
        <View style={s.bellBadge}>
          <Text style={s.bellBadgeText}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Logo() {
  const s = useS();
  const { c } = useApp();
  return (
    <View style={s.logoWrap}>
      <View style={s.logoBox}>
        <Ionicons name="flash" size={18} color={c.onGreen} />
      </View>
      <Text style={s.logoText}>VoltCart</Text>
    </View>
  );
}

/** Customer top bar. The menu button toggles dark / light theme. */
export function AppHeader() {
  const s = useS();
  const { toggleMode, mode } = useApp();
  return (
    <View style={s.headerRow}>
      <RoundButton icon={mode === 'dark' ? 'sunny-outline' : 'moon-outline'} onPress={toggleMode} />
      <Logo />
      <RoundButton icon="notifications-outline" badge="3" />
    </View>
  );
}

/** Simple back-arrow header used on detail screens. */
export function BackHeader({ title, right }) {
  const s = useS();
  const nav = useNavigation();
  return (
    <View style={s.headerRow}>
      <RoundButton icon="arrow-back" onPress={() => nav.goBack()} />
      <Text style={[s.sectionTitle, { fontSize: 16 }]}>{title}</Text>
      {right || <View style={{ width: 42 }} />}
    </View>
  );
}

export function Card({ children, style }) {
  const s = useS();
  return <View style={[s.card, style]}>{children}</View>;
}

export function Badge({ text, style }) {
  const s = useS();
  return (
    <View style={[s.badge, style]}>
      <Text style={s.badgeText}>{text}</Text>
    </View>
  );
}

export function ProductImage({ uri, style, children }) {
  const s = useS();
  const { c } = useApp();
  const [failed, setFailed] = useState(false);
  return (
    <View style={[s.imgFallback, style]}>
      {!failed && uri ? (
        <Image source={{ uri }} style={[StyleSheet.absoluteFill, { resizeMode: 'cover' }]} onError={() => setFailed(true)} />
      ) : (
        <Ionicons name="cube-outline" size={32} color={c.muted} />
      )}
      {children}
    </View>
  );
}

export function PrimaryButton({ label, onPress, icon, style, textStyle }) {
  const s = useS();
  const { c } = useApp();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.primaryBtn, style, pressed && { opacity: 0.85 }]}>
      {icon ? <Ionicons name={icon} size={16} color={c.onGreen} /> : null}
      <Text style={[s.primaryBtnText, textStyle]}>{label}</Text>
    </Pressable>
  );
}

export function GhostButton({ label, onPress, style, textStyle }) {
  const s = useS();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.ghostBtn, style, pressed && { opacity: 0.8 }]}>
      <Text style={[s.ghostBtnText, textStyle]}>{label}</Text>
    </Pressable>
  );
}

export function PlusButton({ onPress }) {
  const s = useS();
  const { c } = useApp();
  return (
    <Pressable onPress={onPress} style={s.plus} hitSlop={6}>
      <Ionicons name="add" size={20} color={c.onGreen} />
    </Pressable>
  );
}

export function SearchBar({ value, onChangeText, placeholder }) {
  const s = useS();
  const { c } = useApp();
  return (
    <View style={s.searchBar}>
      <Ionicons name="search" size={16} color={c.muted} />
      <TextInput
        style={s.searchInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
      />
      <View style={s.searchBtn}>
        <Ionicons name="options-outline" size={18} color={c.onGreen} />
      </View>
    </View>
  );
}

export function SectionHeader({ title, link, onLinkPress }) {
  const s = useS();
  const { c } = useApp();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
      <Text style={s.sectionTitle}>{title}</Text>
      {link ? (
        <Pressable onPress={onLinkPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={s.sectionLink}>{link}</Text>
          <Ionicons name="arrow-forward" size={12} color={c.greenText} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ProductCard({ product, onPress, onAdd }) {
  const s = useS();
  return (
    <Pressable style={s.pCard} onPress={onPress}>
      <ProductImage uri={product.img} style={{ height: 118, borderRadius: radius.sm + 2 }}>
        <Badge text={product.badge} style={{ position: 'absolute', top: 8, left: 8 }} />
      </ProductImage>
      <Text style={s.pName} numberOfLines={1}>{product.name}</Text>
      <Text style={s.pSub} numberOfLines={1}>{product.sub}</Text>
      <View style={s.pPriceRow}>
        <Text style={s.pPrice}>
          {money(product.price, 0)}
          {product.old ? <Text style={s.pOld}>{'  ' + money(product.old, 0)}</Text> : null}
        </Text>
        <PlusButton onPress={onAdd} />
      </View>
    </Pressable>
  );
}

export function ProductGrid({ items, onPress, onAdd }) {
  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ gap: 12 }}>
      {rows.map((row, idx) => (
        <View key={idx} style={{ flexDirection: 'row', gap: 12 }}>
          {row.map((p) => (
            <ProductCard key={p.id} product={p} onPress={() => onPress(p)} onAdd={() => onAdd(p)} />
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

export function Avatar({ uri, initials, size = 40 }) {
  const { c } = useApp();
  const [failed, setFailed] = useState(false);
  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.cardAlt }}
      />
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.cardAlt, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.text, fontWeight: '700', fontSize: size * 0.32 }}>{initials || '?'}</Text>
    </View>
  );
}

export function Row({ icon, title, sub, onPress }) {
  const { c } = useApp();
  return (
    <Pressable onPress={onPress}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 }}>
        <Ionicons name={icon} size={20} color={c.greenText} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>{title}</Text>
          {sub ? <Text style={{ color: c.greenText, fontSize: 11, marginTop: 2 }}>{sub}</Text> : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.text} />
      </Card>
    </Pressable>
  );
}
