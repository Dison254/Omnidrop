import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../store';
import { AppHeader, ProductGrid, Screen, SearchBar, makeStyles } from '../../components/ui';
import { radius } from '../../theme';

const SORTS = [
  { key: 'newest', label: 'Newest' },
  { key: 'price_asc', label: 'Price ↑' },
  { key: 'price_desc', label: 'Price ↓' },
  { key: 'rating', label: 'Top Rated' },
];

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: c.text, fontSize: 26, fontWeight: '900' },
  filterToggle: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill,
    borderWidth: 1, borderColor: c.border, backgroundColor: c.card,
  },
  filterToggleText: { color: c.greenText, fontSize: 12, fontWeight: '800' },
  ready: { color: c.muted, fontSize: 11, fontWeight: '700', marginTop: 6 },
  panel: {
    marginTop: 12, padding: 14, borderRadius: radius.md,
    borderWidth: 1, borderColor: c.border, backgroundColor: c.card, gap: 10,
  },
  label: { color: c.muted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1, height: 38, paddingHorizontal: 10, borderRadius: 10,
    borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, color: c.text, fontSize: 12,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, marginBottom: 14 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
  chipActive: { backgroundColor: c.green, borderColor: c.green },
  chipText: { color: c.text, fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: c.onGreen },
  reset: { color: c.greenText, fontSize: 12, fontWeight: '800', alignSelf: 'flex-end' },
  empty: { color: c.muted, textAlign: 'center', marginTop: 40 },
}));

export default function CategoriesScreen({ navigation, route }) {
  const s = useS();
  const { c, addToCart, catalog, categories, liveCatalog } = useApp();
  const [cat, setCat] = useState('All Tech');
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState('newest');

  const chips = ['All Tech', ...categories.map((x) => x.key)];

  useEffect(() => {
    if (route.params?.cat) setCat(route.params.cat);
    if (route.params?.query !== undefined) setQuery(route.params.query);
  }, [route.params]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const min = minPrice ? Number(minPrice) : null;
    const max = maxPrice ? Number(maxPrice) : null;

    const filtered = catalog.filter((p) => {
      if (cat !== 'All Tech' && p.cat !== cat) return false;
      if (inStockOnly && !p.inStock) return false;
      if (min !== null && p.price < min) return false;
      if (max !== null && p.price > max) return false;
      if (q && !`${p.name} ${p.sub} ${p.cat}`.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sort === 'price_asc') return a.price - b.price;
      if (sort === 'price_desc') return b.price - a.price;
      if (sort === 'rating') return (b.rating || 0) - (a.rating || 0);
      return 0;
    });
  }, [catalog, cat, query, minPrice, maxPrice, inStockOnly, sort]);

  const reset = () => {
    setCat('All Tech');
    setQuery('');
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
    setSort('newest');
  };

  return (
    <Screen>
      <AppHeader />
      <View style={s.pad}>
        <View style={s.titleRow}>
          <Text style={s.title}>Browse &amp; Filter</Text>
          <Pressable style={s.filterToggle} onPress={() => setShowFilters((v) => !v)}>
            <Ionicons name="options-outline" size={14} color={c.greenText} />
            <Text style={s.filterToggleText}>{showFilters ? 'Hide' : 'Filters'}</Text>
          </Pressable>
        </View>
        <Text style={s.ready}>{items.length} {liveCatalog ? 'live' : 'demo'} items</Text>

        <View style={{ marginTop: 10 }}>
          <SearchBar value={query} onChangeText={setQuery} placeholder="Search laptops, phones, audio..." />
        </View>

        {showFilters ? (
          <View style={s.panel}>
            <Text style={s.label}>Price Range (KES)</Text>
            <View style={s.row}>
              <TextInput
                style={s.input}
                value={minPrice}
                onChangeText={setMinPrice}
                placeholder="Min KES"
                placeholderTextColor={c.muted}
                keyboardType="numeric"
              />
              <TextInput
                style={s.input}
                value={maxPrice}
                onChangeText={setMaxPrice}
                placeholder="Max KES"
                placeholderTextColor={c.muted}
                keyboardType="numeric"
              />
            </View>

            <Text style={s.label}>Sort By</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {SORTS.map((opt) => (
                <Pressable
                  key={opt.key}
                  onPress={() => setSort(opt.key)}
                  style={[s.chip, sort === opt.key && s.chipActive]}
                >
                  <Text style={[s.chipText, sort === opt.key && s.chipTextActive]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Pressable
                onPress={() => setInStockOnly((v) => !v)}
                style={[s.chip, inStockOnly && s.chipActive]}
              >
                <Text style={[s.chipText, inStockOnly && s.chipTextActive]}>
                  {inStockOnly ? '✓ In stock only' : 'In stock only'}
                </Text>
              </Pressable>
              <Pressable onPress={reset}>
                <Text style={s.reset}>Reset</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={s.chips}>
          {chips.map((name) => (
            <Pressable key={name} onPress={() => setCat(name)} style={[s.chip, cat === name && s.chipActive]}>
              <Text style={[s.chipText, cat === name && s.chipTextActive]}>{name}</Text>
            </Pressable>
          ))}
        </View>

        {items.length ? (
          <ProductGrid
            items={items}
            onPress={(p) => navigation.navigate('ProductDetail', { id: p.id })}
            onAdd={(p) => addToCart(p, null, p.price)}
          />
        ) : (
          <Text style={s.empty}>No products match your filters.</Text>
        )}
      </View>
    </Screen>
  );
}
