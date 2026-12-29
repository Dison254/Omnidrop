import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../store';
import { catalogApi, reviewsApi } from '../../api';
import { getProduct } from '../../data';
import { minorToKES } from '../../format';
import { BackHeader, Badge, ProductImage, RoundButton, Screen, PrimaryButton, makeStyles, money } from '../../components/ui';
import { radius } from '../../theme';

const isUUID = (s) =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

const COLOUR_MAP = {
  black: '#111111', white: '#f5f5f5', blue: '#2563eb', silver: '#cbd5e1',
  grey: '#6b7280', gray: '#6b7280', gold: '#d4af37', green: '#16a34a',
  red: '#dc2626', titanium: '#8e8d8a', purple: '#7c3aed',
};
const isColorKey = (k) => /colou?r/i.test(k);

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16 },
  hero: { height: 290, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border },
  zoomBadge: {
    position: 'absolute', bottom: 10, right: 10, paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.65)', flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  zoomText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  thumbs: { marginTop: 10, marginBottom: 4 },
  thumb: { width: 64, height: 64, borderRadius: 10, borderWidth: 2, borderColor: c.border, marginRight: 8, overflow: 'hidden', backgroundColor: c.card },
  thumbOn: { borderColor: c.green },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  express: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  expressText: { color: c.greenText, fontSize: 11, fontWeight: '700' },
  rating: { color: c.text, fontSize: 11, fontWeight: '800' },
  name: { color: c.text, fontSize: 26, fontWeight: '900', marginTop: 6 },
  price: { color: c.text, fontSize: 22, fontWeight: '900', marginTop: 4 },
  old: { color: c.muted, fontSize: 12, textDecorationLine: 'line-through', fontWeight: '400' },
  desc: { color: c.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  h: { color: c.text, fontSize: 14, fontWeight: '800', marginTop: 20, marginBottom: 10 },
  optRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  swatchOn: { borderColor: c.green, backgroundColor: c.cardAlt },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  optText: { color: c.text, fontWeight: '700', fontSize: 12 },
  table: { borderRadius: 12, borderWidth: 1, borderColor: c.border, overflow: 'hidden', backgroundColor: c.card },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.border },
  th: { width: '40%', padding: 10, backgroundColor: c.cardAlt, color: c.muted, fontSize: 11, fontWeight: '700' },
  td: { flex: 1, padding: 10, color: c.text, fontSize: 11, fontWeight: '700' },
  reviewCard: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, marginBottom: 8, gap: 4 },
  rbar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  rtrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.border, overflow: 'hidden' },
  rfill: { height: '100%', backgroundColor: c.green, borderRadius: 3 },
  recCard: { width: 140, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 8, marginRight: 10, gap: 6 },
  recImg: { height: 96, borderRadius: 10 },
  recName: { color: c.text, fontSize: 12, fontWeight: '800' },
  recPrice: { color: c.greenText, fontSize: 12, fontWeight: '900' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.tabBg },
  totalLabel: { color: c.muted, fontSize: 11 },
  total: { color: c.text, fontSize: 18, fontWeight: '900' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center' },
  modalImg: { width: '94%', height: '75%' },
  modalClose: { position: 'absolute', top: 46, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
}));

export default function ProductDetailScreen({ route, navigation }) {
  const s = useS();
  const { c, apiOnline, catalog, addToCart, favorites, toggleFavorite } = useApp();
  const id = route.params.id;
  const [live, setLive] = useState(null);
  const [loading, setLoading] = useState(false);
  const [imgIdx, setImgIdx] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [selectedAttrs, setSelectedAttrs] = useState({});
  const [pickedId, setPickedId] = useState(null);
  const [opt, setOpt] = useState(null);
  const [reviews, setReviews] = useState(null);

  useEffect(() => {
    setImgIdx(0);
    setLightbox(false);
    setSelectedAttrs({});
    setPickedId(null);
    setReviews(null);
    if (!apiOnline || !isUUID(id)) {
      setLive(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    catalogApi.getProduct(id)
      .then((d) => { if (!cancelled) setLive(d); })
      .catch(() => { if (!cancelled) setLive(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    reviewsApi.listForProduct(id)
      .then((r) => { if (!cancelled) setReviews(r); })
      .catch(() => null);
    return () => { cancelled = true; };
  }, [apiOnline, id]);

  const demoProduct = !live ? getProduct(id) : null;
  const fav = favorites.includes(id);
  const recommendations = useMemo(() => catalog.filter((p) => p.id !== id).slice(0, 6), [catalog, id]);

  const images = useMemo(() => {
    if (live?.images?.length) return live.images.map((i) => i.url);
    if (demoProduct) return [demoProduct.img, demoProduct.img];
    return [];
  }, [live, demoProduct]);

  const attrGroups = useMemo(() => {
    if (!live?.variants?.length) return [];
    const map = {};
    live.variants.forEach((v) => {
      Object.entries(v.attributes || {}).forEach(([k, val]) => {
        if (!val) return;
        if (!map[k]) map[k] = new Set();
        map[k].add(String(val));
      });
    });
    return Object.entries(map).map(([key, set]) => ({ key, values: Array.from(set) }));
  }, [live]);

  const activeImg = images[imgIdx] || images[0] || '';

  if (loading) {
    return (
      <Screen edges={['top', 'bottom']}>
        <BackHeader title="Product Details" />
        <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={c.green} /></View>
      </Screen>
    );
  }

  const renderGallery = (badgeText) => (
    <>
      <Pressable onPress={() => activeImg && setLightbox(true)}>
        <ProductImage uri={activeImg} style={s.hero}>
          <Badge text={badgeText} style={{ position: 'absolute', top: 12, left: 12 }} />
          {activeImg ? (
            <View style={s.zoomBadge}>
              <Ionicons name="expand-outline" size={12} color="#fff" />
              <Text style={s.zoomText}>Full view</Text>
            </View>
          ) : null}
        </ProductImage>
      </Pressable>
      {images.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.thumbs}>
          {images.map((uri, i) => (
            <Pressable key={`${uri}-${i}`} onPress={() => setImgIdx(i)} style={[s.thumb, i === imgIdx && s.thumbOn]}>
              <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </>
  );

  const renderRecommendations = () => (
    recommendations.length ? (
      <>
        <Text style={s.h}>You May Also Like</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {recommendations.map((p) => (
            <Pressable key={p.id} style={s.recCard} onPress={() => navigation.push('ProductDetail', { id: p.id })}>
              <ProductImage uri={p.img} style={s.recImg} />
              <Text style={s.recName} numberOfLines={1}>{p.name}</Text>
              <Text style={s.recPrice}>{money(p.price)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </>
    ) : null
  );

  const renderLightbox = () => (
    <Modal visible={lightbox} transparent animationType="fade" onRequestClose={() => setLightbox(false)}>
      <Pressable style={s.modalBg} onPress={() => setLightbox(false)}>
        {activeImg ? <Image source={{ uri: activeImg }} style={s.modalImg} resizeMode="contain" /> : null}
        <Pressable style={s.modalClose} onPress={() => setLightbox(false)}>
          <Ionicons name="close" size={22} color="#fff" />
        </Pressable>
      </Pressable>
    </Modal>
  );

  if (live) {
    const variants = live.variants || [];
    const selected =
      variants.find((v) => v.id === pickedId) ||
      variants.find((v) => v.available > 0) ||
      variants[0];
    const price = selected ? minorToKES(selected.price) : 0;
    const specs = [
      ['Brand', live.brand || '—'],
      ['Category', live.category || '—'],
      ...(live.specifications ? Object.entries(live.specifications) : []),
      ['Warranty', `${live.warranty_period_days ?? 365} days`],
      ['Returns', `${live.return_period_days ?? 7} days`],
    ];
    const avg = reviews?.average_rating ?? 0;
    const totalReviews = reviews?.total_reviews ?? 0;
    const dist = reviews?.distribution ?? live.rating_distribution ?? {};

    const onSelectAttr = (key, val) => {
      const next = { ...selectedAttrs, [key]: val };
      setSelectedAttrs(next);
      const match = variants.find((v) =>
        Object.entries(next).every(([k, vVal]) => String(v.attributes?.[k] ?? '') === vVal)
      );
      if (match) setPickedId(match.id);
    };

    const add = async () => {
      if (!selected) return;
      const label = Object.values(selected.attributes || {}).filter(Boolean).join(' · ') || selected.sku;
      const res = await addToCart(
        { id: live.id, name: live.name, sub: `${selected.sku} · ${selected.available} left`, img: activeImg, price },
        label,
        price,
        selected.id
      );
      if (res?.ok === false) {
        Alert.alert('Could not add', res.error || 'Please try again.');
        return;
      }
      Alert.alert('Added to cart', `${live.name} · ${label} is in your cart.`, [
        { text: 'Keep shopping' },
        { text: 'View cart', onPress: () => navigation.navigate('Tabs', { screen: 'Cart' }) },
      ]);
    };

    const footer = (
      <View style={s.bar}>
        <View>
          <Text style={s.totalLabel}>Total Price</Text>
          <Text style={s.total}>{money(price)}</Text>
        </View>
        <PrimaryButton label="Add to Cart" icon="cart-outline" onPress={add} style={{ flex: 1, opacity: selected && selected.available > 0 ? 1 : 0.5 }} />
      </View>
    );

    return (
      <Screen footer={footer} edges={['top', 'bottom']}>
        <BackHeader title="Product Details" right={<RoundButton icon={fav ? 'heart' : 'heart-outline'} color={fav ? c.greenText : c.text} onPress={() => toggleFavorite(id)} />} />
        <View style={s.pad}>
          {renderGallery(selected && selected.available > 0 ? 'IN STOCK' : 'OUT OF STOCK')}

          <View style={s.metaRow}>
            <View style={s.express}><Ionicons name="flash" size={13} color={c.greenText} /><Text style={s.expressText}>Chuka Free Delivery</Text></View>
            <Text style={s.rating}>★ {avg ? avg.toFixed(1) : 'New'} ({totalReviews})</Text>
          </View>
          <Text style={s.name}>{live.name}</Text>
          <Text style={s.price}>{money(price)}</Text>
          {live.description ? <Text style={s.desc}>{live.description}</Text> : null}

          {attrGroups.map((g) => (
            <View key={g.key}>
              <Text style={[s.h, { textTransform: 'capitalize' }]}>{g.key}</Text>
              <View style={s.optRow}>
                {g.values.map((val) => {
                  const active = String(selected?.attributes?.[g.key] ?? '') === val;
                  const hex = isColorKey(g.key) ? COLOUR_MAP[val.toLowerCase()] : undefined;
                  return (
                    <Pressable key={val} onPress={() => onSelectAttr(g.key, val)} style={[s.swatch, active && s.swatchOn]}>
                      {hex ? <View style={[s.dot, { backgroundColor: hex }]} /> : null}
                      <Text style={s.optText}>{val}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}

          <Text style={s.h}>General Specifications</Text>
          <View style={s.table}>
            {specs.map(([k, v], i) => (
              <View key={k} style={[s.tr, i === specs.length - 1 && { borderBottomWidth: 0 }]}>
                <Text style={s.th}>{k}</Text>
                <Text style={s.td}>{String(v)}</Text>
              </View>
            ))}
          </View>

          <Text style={s.h}>Customer Reviews ({totalReviews})</Text>
          <View style={s.reviewCard}>
            {[5, 4, 3, 2, 1].map((star) => {
              const cnt = Number(dist[String(star)] ?? 0);
              const pct = totalReviews > 0 ? Math.round((cnt / totalReviews) * 100) : 0;
              return (
                <View key={star} style={s.rbar}>
                  <Text style={{ color: c.muted, fontSize: 11, width: 22 }}>{star}★</Text>
                  <View style={s.rtrack}><View style={[s.rfill, { width: `${pct}%` }]} /></View>
                  <Text style={{ color: c.muted, fontSize: 11, width: 20, textAlign: 'right' }}>{cnt}</Text>
                </View>
              );
            })}
          </View>
          {reviews?.items?.length ? reviews.items.map((r) => (
            <View key={r.id} style={s.reviewCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 12 }}>{r.author}</Text>
                <Text style={{ color: c.greenText, fontSize: 12 }}>{'★'.repeat(r.rating)}</Text>
              </View>
              {r.comment ? <Text style={s.desc}>{r.comment}</Text> : null}
            </View>
          )) : <Text style={s.desc}>No reviews yet. Verified buyers can review after delivery.</Text>}

          {renderRecommendations()}
        </View>
        {renderLightbox()}
      </Screen>
    );
  }

  // ---- demo fallback ----
  const product = demoProduct;
  const defaultOpt = product.options ? product.options.find((o) => o.delta === 0) || product.options[0] : null;
  const activeOpt = opt || defaultOpt;
  const price = (product.price + (activeOpt ? activeOpt.delta : 0)) * 100;
  const demoColours = ['Midnight Black', 'Titanium Silver', 'Ocean Blue'];
  const pickedColour = selectedAttrs.colour || demoColours[0];
  const specs = [
    ['Category', product.cat],
    ...product.specs.map((sp) => [sp.label, sp.value]),
    ['Warranty', '365 days (OEM)'],
    ['Returns', '7 days eligible'],
  ];

  const add = async () => {
    const label = [pickedColour, activeOpt?.label].filter(Boolean).join(' · ');
    await addToCart({ ...product, price }, label, price);
    Alert.alert('Added to cart', `${product.name} · ${label} is in your cart.`, [
      { text: 'Keep shopping' },
      { text: 'View cart', onPress: () => navigation.navigate('Tabs', { screen: 'Cart' }) },
    ]);
  };

  const footer = (
    <View style={s.bar}>
      <View>
        <Text style={s.totalLabel}>Total Price</Text>
        <Text style={s.total}>{money(price)}</Text>
      </View>
      <PrimaryButton label="Add to Cart" icon="cart-outline" onPress={add} style={{ flex: 1 }} />
    </View>
  );

  return (
    <Screen footer={footer} edges={['top', 'bottom']}>
      <BackHeader title="Product Details" right={<RoundButton icon={fav ? 'heart' : 'heart-outline'} color={fav ? c.greenText : c.text} onPress={() => toggleFavorite(product.id)} />} />
      <View style={s.pad}>
        {renderGallery(product.badge)}

        <View style={s.metaRow}>
          <View style={s.express}><Ionicons name="flash" size={13} color={c.greenText} /><Text style={s.expressText}>Chuka Free Delivery</Text></View>
          <Text style={s.rating}>★ {product.rating} ({product.reviews})</Text>
        </View>
        <Text style={s.name}>{product.name}</Text>
        <Text style={s.price}>
          {money(price)}
          {product.old ? <Text style={s.old}>{'  ' + money((product.old + (activeOpt ? activeOpt.delta : 0)) * 100)}</Text> : null}
        </Text>
        <Text style={s.desc}>{product.desc}</Text>

        <Text style={s.h}>Colour</Text>
        <View style={s.optRow}>
          {demoColours.map((col) => {
            const k = col.split(' ').pop().toLowerCase();
            return (
              <Pressable key={col} onPress={() => setSelectedAttrs((x) => ({ ...x, colour: col }))} style={[s.swatch, pickedColour === col && s.swatchOn]}>
                <View style={[s.dot, { backgroundColor: COLOUR_MAP[k] || '#888' }]} />
                <Text style={s.optText}>{col}</Text>
              </Pressable>
            );
          })}
        </View>

        {product.options ? (
          <>
            <Text style={s.h}>{product.cat === 'Smart' ? 'Case Size' : 'Storage Capacity'}</Text>
            <View style={s.optRow}>
              {product.options.map((o) => (
                <Pressable key={o.label} onPress={() => setOpt(o)} style={[s.swatch, activeOpt?.label === o.label && s.swatchOn]}>
                  <Text style={s.optText}>{o.label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        <Text style={s.h}>General Specifications</Text>
        <View style={s.table}>
          {specs.map(([k, v], i) => (
            <View key={k} style={[s.tr, i === specs.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={s.th}>{k}</Text>
              <Text style={s.td}>{v}</Text>
            </View>
          ))}
        </View>

        <Text style={s.h}>Customer Reviews ({product.reviews})</Text>
        <View style={s.reviewCard}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 12 }}>Faith W.</Text>
            <Text style={{ color: c.greenText, fontSize: 12 }}>★★★★★</Text>
          </View>
          <Text style={s.desc}>Delivered to Ndangani in under 30 mins. Smooth OTP verification.</Text>
        </View>

        {renderRecommendations()}
      </View>
      {renderLightbox()}
    </Screen>
  );
}
