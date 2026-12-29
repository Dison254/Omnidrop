import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../store';
import { minorToKES } from '../../format';
import { AppHeader, Card, PrimaryButton, ProductImage, Screen, makeStyles, money } from '../../components/ui';
import { radius } from '../../theme';

const useS = makeStyles((c) => ({
  pad: { paddingHorizontal: 16 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 },
  title: { color: c.text, fontSize: 26, fontWeight: '900' },
  count: { color: c.greenText, fontSize: 10, fontWeight: '700', marginBottom: 6 },
  addr: { padding: 12, gap: 10, marginBottom: 12 },
  addrTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  addrTitle: { color: c.text, fontSize: 13, fontWeight: '800' },
  addrSub: { color: c.muted, fontSize: 10, marginTop: 2 },
  change: { color: c.greenText, fontSize: 12, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.cardAlt },
  chipOn: { backgroundColor: c.green, borderColor: c.green },
  chipText: { color: c.text, fontSize: 11, fontWeight: '700' },
  chipTextOn: { color: c.onGreen },
  input: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
    color: c.text,
    fontSize: 12,
    marginBottom: 8,
  },
  tabs: { flexDirection: 'row', backgroundColor: c.cardAlt, borderRadius: radius.pill, padding: 3, borderWidth: 1, borderColor: c.border, marginBottom: 10 },
  tab: { flex: 1, paddingVertical: 7, borderRadius: radius.pill, alignItems: 'center' },
  tabOn: { backgroundColor: c.green },
  tabText: { color: c.text, fontSize: 11, fontWeight: '800' },
  tabTextOn: { color: c.onGreen },
  item: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 12, marginBottom: 10 },
  itemName: { color: c.text, fontSize: 14, fontWeight: '800' },
  itemSub: { color: c.greenText, fontSize: 10, marginTop: 2 },
  itemPrice: { color: c.text, fontSize: 15, fontWeight: '800', marginTop: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: c.border, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: c.cardAlt },
  qty: { color: c.text, fontWeight: '800', minWidth: 14, textAlign: 'center' },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  sumLabel: { color: c.muted, fontSize: 12 },
  sumVal: { color: c.text, fontSize: 12, fontWeight: '700' },
  divider: { height: 1, backgroundColor: c.border, marginVertical: 6 },
  totalLabel: { color: c.text, fontSize: 16, fontWeight: '900' },
  empty: { color: c.muted, textAlign: 'center', marginVertical: 40 },
  recTitle: { color: c.text, fontSize: 16, fontWeight: '900', marginTop: 20, marginBottom: 10 },
  recCard: { width: 148, backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 8, marginRight: 10, gap: 6 },
  recName: { color: c.text, fontSize: 12, fontWeight: '800' },
  recPrice: { color: c.greenText, fontSize: 12, fontWeight: '900' },
  recBtn: { backgroundColor: c.green, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  recBtnText: { color: c.onGreen, fontSize: 11, fontWeight: '900' },
}));

export default function CartScreen({ navigation }) {
  const s = useS();
  const {
    c, authUser, addresses, catalog, cart, cartCount, cartTotal,
    addToCart, changeQty, placeOrder, createAddress, quoteDelivery, setRole,
  } = useApp();

  const [selectedAddrId, setSelectedAddrId] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('mpesa');
  const [phone, setPhone] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [busy, setBusy] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [addrTown, setAddrTown] = useState('Chuka');
  const [addrEstate, setAddrEstate] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');

  useEffect(() => {
    if (authUser?.phone && !phone) setPhone(authUser.phone);
  }, [authUser, phone]);

  useEffect(() => {
    if (addresses.length && !selectedAddrId) {
      const def = addresses.find((a) => a.is_default) || addresses[0];
      setSelectedAddrId(def.id);
    }
  }, [addresses, selectedAddrId]);

  useEffect(() => {
    if (!selectedAddrId) {
      setDeliveryFee(0);
      return;
    }
    let cancelled = false;
    quoteDelivery(selectedAddrId).then((q) => {
      if (!cancelled && q) setDeliveryFee(minorToKES(q.delivery_fee));
    });
    return () => { cancelled = true; };
  }, [quoteDelivery, selectedAddrId]);

  const saveAddr = async () => {
    if (!addrTown.trim()) return;
    const res = await createAddress({
      label: 'Home',
      county: 'Tharaka Nithi',
      town: addrTown.trim(),
      estate: addrEstate.trim(),
      landmark: addrLandmark.trim(),
    });
    if (!res.ok) {
      Alert.alert('Address error', res.error || 'Could not save address');
      return;
    }
    if (res.id) setSelectedAddrId(res.id);
    setShowAdd(false);
    setAddrEstate('');
    setAddrLandmark('');
  };

  const pay = async () => {
    if (!cart.length || busy) return;
    setBusy(true);
    try {
      const res = await placeOrder({
        addressId: selectedAddrId || undefined,
        paymentMethod,
        phone: paymentMethod === 'mpesa' ? phone : undefined,
        couponCode: couponCode.trim() || undefined,
      });
      if (!res.ok) {
        Alert.alert('Checkout failed', res.error || 'Please try again.');
        return;
      }
      const msg = res.mpesaMessage
        ? `Order ${res.orderNumber} (${money(res.total)}).\n\n${res.mpesaMessage}`
        : `Order ${res.orderNumber} placed (${money(res.total)}).`;
      Alert.alert('Order placed', msg, [
        { text: 'Track order', onPress: () => navigation.navigate('Orders') },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const activeAddr = addresses.find((a) => a.id === selectedAddrId);
  const grandTotal = cartTotal + deliveryFee;
  const inCartIds = new Set(cart.map((i) => i.id));
  const cartRecs = catalog.filter((p) => !inCartIds.has(p.id) && p.inStock).slice(0, 6);

  return (
    <Screen>
      <AppHeader />
      <View style={s.pad}>
        <View style={s.titleRow}>
          <Text style={s.title}>Your Cart</Text>
          <Text style={s.count}>{cartCount} {cartCount === 1 ? 'item' : 'items'}</Text>
        </View>

        <Card style={s.addr}>
          <View style={s.addrTop}>
            <Ionicons name="location-outline" size={20} color={c.greenText} />
            <View style={{ flex: 1 }}>
              <Text style={s.addrTitle}>
                {activeAddr ? `${activeAddr.label} · ${[activeAddr.estate, activeAddr.town].filter(Boolean).join(', ')}` : 'Chuka Town · Free delivery zone'}
              </Text>
              <Text style={s.addrSub}>
                {authUser ? 'Select or add delivery address' : 'Sign in for real M-Pesa & COD checkout'}
              </Text>
            </View>
            {authUser ? (
              <Pressable onPress={() => setShowAdd((v) => !v)}>
                <Text style={s.change}>{showAdd ? 'Close' : '+ Add'}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => setRole('auth')}>
                <Text style={s.change}>Sign in</Text>
              </Pressable>
            )}
          </View>

          {authUser && addresses.length > 0 ? (
            <View style={s.chips}>
              {addresses.map((a) => (
                <Pressable key={a.id} onPress={() => setSelectedAddrId(a.id)} style={[s.chip, selectedAddrId === a.id && s.chipOn]}>
                  <Text style={[s.chipText, selectedAddrId === a.id && s.chipTextOn]}>{a.label} · {a.town}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {showAdd ? (
            <View>
              <TextInput style={s.input} value={addrTown} onChangeText={setAddrTown} placeholder="Town (e.g. Chuka)" placeholderTextColor={c.muted} />
              <TextInput style={s.input} value={addrEstate} onChangeText={setAddrEstate} placeholder="Estate / Area" placeholderTextColor={c.muted} />
              <TextInput style={s.input} value={addrLandmark} onChangeText={setAddrLandmark} placeholder="Landmark / Directions" placeholderTextColor={c.muted} />
              <PrimaryButton label="Save Address" onPress={saveAddr} />
            </View>
          ) : null}
        </Card>

        {cart.length === 0 ? (
          <Text style={s.empty}>Your cart is empty. Add some gear!</Text>
        ) : (
          cart.map((item) => (
            <Card key={item.key} style={s.item}>
              <ProductImage uri={item.img} style={{ width: 54, height: 54, borderRadius: 12 }} />
              <View style={{ flex: 1 }}>
                <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
                <Text style={s.itemSub}>{item.option ? item.option + ' · ' : ''}{item.sub}</Text>
                <Text style={s.itemPrice}>{money(item.price)}</Text>
              </View>
              <View style={s.stepper}>
                <Pressable onPress={() => changeQty(item.key, -1)} hitSlop={8}>
                  <Ionicons name="remove" size={14} color={c.text} />
                </Pressable>
                <Text style={s.qty}>{item.qty}</Text>
                <Pressable onPress={() => changeQty(item.key, 1)} hitSlop={8}>
                  <Ionicons name="add" size={14} color={c.text} />
                </Pressable>
              </View>
            </Card>
          ))
        )}

        <Card style={{ padding: 14, marginTop: 4 }}>
          <View style={s.tabs}>
            <Pressable style={[s.tab, paymentMethod === 'mpesa' && s.tabOn]} onPress={() => setPaymentMethod('mpesa')}>
              <Text style={[s.tabText, paymentMethod === 'mpesa' && s.tabTextOn]}>M-Pesa</Text>
            </Pressable>
            <Pressable style={[s.tab, paymentMethod === 'cod' && s.tabOn]} onPress={() => setPaymentMethod('cod')}>
              <Text style={[s.tabText, paymentMethod === 'cod' && s.tabTextOn]}>Cash on Delivery</Text>
            </Pressable>
          </View>

          {paymentMethod === 'mpesa' ? (
            <TextInput
              style={s.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="M-Pesa phone (e.g. 0712345678)"
              placeholderTextColor={c.muted}
              keyboardType="phone-pad"
            />
          ) : null}

          <TextInput
            style={s.input}
            value={couponCode}
            onChangeText={setCouponCode}
            placeholder="Promo / coupon code (optional)"
            placeholderTextColor={c.muted}
            autoCapitalize="characters"
          />

          <View style={s.sumRow}>
            <Text style={s.sumLabel}>Subtotal</Text>
            <Text style={s.sumVal}>{money(cartTotal)}</Text>
          </View>
          <View style={s.sumRow}>
            <Text style={s.sumLabel}>Delivery Fee</Text>
            <Text style={[s.sumVal, { color: deliveryFee === 0 ? c.greenText : c.text }]}>
              {deliveryFee === 0 ? 'Free' : money(deliveryFee)}
            </Text>
          </View>
          <View style={s.divider} />
          <View style={[s.sumRow, { marginTop: 8 }]}>
            <Text style={s.totalLabel}>Total</Text>
            <Text style={s.totalLabel}>{money(grandTotal)}</Text>
          </View>
          <PrimaryButton
            label={busy ? 'Processing…' : paymentMethod === 'mpesa' ? `Pay ${money(grandTotal)} (M-Pesa)` : `Place COD Order (${money(grandTotal)})`}
            onPress={pay}
            style={{ opacity: cart.length && !busy ? 1 : 0.5, marginTop: 4 }}
          />
        </Card>

        {cartRecs.length > 0 ? (
          <>
            <Text style={s.recTitle}>Recommended For You</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              {cartRecs.map((p) => (
                <View key={p.id} style={s.recCard}>
                  <Pressable onPress={() => navigation.navigate('ProductDetail', { id: p.id })}>
                    <ProductImage uri={p.img} style={{ height: 92, borderRadius: 10 }} />
                  </Pressable>
                  <Text style={s.recName} numberOfLines={1}>{p.name}</Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={s.recPrice}>{money(p.price)}</Text>
                    <Pressable style={s.recBtn} onPress={() => addToCart(p, null, p.price)}>
                      <Text style={s.recBtnText}>+ Add</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
