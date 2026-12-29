import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useApp } from '../../store';
import { CATEGORIES, PRODUCTS, getProduct } from '../../data';
import {
  AppHeader, ProductGrid, ProductImage, Screen, SearchBar, SectionHeader, makeStyles,
} from '../../components/ui';
import { radius } from '../../theme';

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16 },
  welcome: { color: c.greenText, fontSize: 12, fontWeight: '700', marginTop: 4 },
  heroRow: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 6 },
  heroTitle: { color: c.text, fontSize: 28, fontWeight: '900', lineHeight: 32 },
  heroAccent: { color: c.greenText, fontSize: 28, fontWeight: '900', lineHeight: 32 },
  heroSub: { color: c.muted, fontSize: 11, marginTop: 8, lineHeight: 16 },
  heroImg: { width: 130, height: 130, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border },
  catRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
  catItem: { alignItems: 'center', gap: 6, width: 62 },
  catCircle: { width: 54, height: 54, borderRadius: 27, borderWidth: 1, borderColor: c.border, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  catCircleActive: { borderColor: c.green, backgroundColor: c.cardAlt },
  catLabel: { color: c.muted, fontSize: 11, fontWeight: '600' },
  promo: { marginTop: 20, height: 96, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, overflow: 'hidden', backgroundColor: c.card, justifyContent: 'center' },
  promoKicker: { color: c.greenText, fontSize: 10, fontWeight: '800' },
  promoTitle: { color: c.text, fontSize: 18, fontWeight: '900', marginTop: 2 },
  promoSub: { color: c.muted, fontSize: 10, marginTop: 2 },
  promoBtn: { marginTop: 8, alignSelf: 'flex-start', flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: c.green, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6 },
  promoBtnText: { color: c.onGreen, fontWeight: '800', fontSize: 12 },
  star: { position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: c.green, alignItems: 'center', justifyContent: 'center' },
  features: { marginTop: 18, flexDirection: 'row', justifyContent: 'space-between', backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: 12 },
  feature: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  featureTitle: { color: c.text, fontSize: 10, fontWeight: '800' },
  featureSub: { color: c.muted, fontSize: 9 },
}));

export default function HomeScreen({ navigation }) {
  const s = useS();
  const { c, addToCart, catalog, categories, authUser } = useApp();
  const [query, setQuery] = useState('');

  const search = () => navigation.navigate('Categories', { query });
  const heroImg = catalog[0]?.img || getProduct('apex').img;
  const promoImg = catalog[1]?.img || getProduct('buds').img;
  const bestSellers = catalog.slice(0, 4);

  return (
    <Screen>
      <AppHeader />
      <View style={s.pad}>
        <Text style={s.welcome}>
          {authUser ? `Welcome back, ${authUser.full_name.split(' ')[0]}` : 'Chuka Town · Free delivery'}
        </Text>
        <View style={s.heroRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.heroTitle}>Your Everyday</Text>
            <Text style={s.heroAccent}>Tech Gear,</Text>
            <Text style={s.heroTitle}>Delivered</Text>
            <Text style={s.heroSub}>Phones, audio, laptops & smart gear in 45 mins.</Text>
          </View>
          <ProductImage uri={heroImg} style={s.heroImg} />
        </View>

        <View style={{ marginTop: 18 }}>
          <SearchBar value={query} onChangeText={setQuery} placeholder="Search for electronics..." />
        </View>
        {query.length > 0 ? (
          <Pressable onPress={search} style={{ marginTop: 8 }}>
            <Text style={{ color: c.greenText, fontWeight: '700', fontSize: 12 }}>See results for "{query}" →</Text>
          </Pressable>
        ) : null}

        <View style={s.catRow}>
          {categories.slice(0, 5).map((cat, i) => (
            <Pressable key={cat.key} style={s.catItem} onPress={() => navigation.navigate('Categories', { cat: cat.key })}>
              <View style={[s.catCircle, i === 0 && s.catCircleActive]}>
                <Ionicons name={cat.icon || 'grid-outline'} size={22} color={i === 0 ? c.greenText : c.text} />
              </View>
              <Text style={s.catLabel} numberOfLines={1}>{cat.key}</Text>
            </Pressable>
          ))}
        </View>

        <View style={s.promo}>
          <ProductImage
            uri={promoImg}
            style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '60%' }}
          />
          <LinearGradient
            colors={[c.promoFrom, c.promoFrom, c.promoTo]}
            locations={[0, 0.45, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
          />
          <View style={{ paddingLeft: 14 }}>
            <Text style={s.promoKicker}>WEEKEND SPECIAL</Text>
            <Text style={s.promoTitle}>Up to 30% Off</Text>
            <Text style={s.promoSub}>On Wireless Audio & Smart Gear</Text>
            <Pressable style={s.promoBtn} onPress={() => navigation.navigate('Categories', { cat: 'Audio' })}>
              <Text style={s.promoBtnText}>Shop Now</Text>
              <Ionicons name="arrow-forward" size={12} color={c.onGreen} />
            </Pressable>
          </View>
          <View style={s.star}>
            <Ionicons name="star" size={13} color={c.onGreen} />
          </View>
        </View>

        <View style={{ marginTop: 22 }}>
          <SectionHeader title="Best Sellers" link="See all" onLinkPress={() => navigation.navigate('Categories', { cat: 'All Tech' })} />
          <ProductGrid
            items={bestSellers}
            onPress={(p) => navigation.navigate('ProductDetail', { id: p.id })}
            onAdd={(p) => addToCart(p, null, p.price)}
          />
        </View>

        <View style={s.features}>
          {[
            ['flash-outline', '45-Min Drop', 'Live rider GPS'],
            ['pricetag-outline', 'Best Prices', 'Direct deals'],
            ['shield-checkmark-outline', '1-Yr Warranty', 'Sealed OEM'],
          ].map(([icon, t, sub]) => (
            <View key={t} style={s.feature}>
              <Ionicons name={icon} size={16} color={c.greenText} />
              <View>
                <Text style={s.featureTitle}>{t}</Text>
                <Text style={s.featureSub}>{sub}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>
    </Screen>
  );
}
