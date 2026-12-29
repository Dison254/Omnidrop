import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { useApp } from '../store';
import AuthScreen from '../screens/AuthScreen';
import HomeScreen from '../screens/customer/HomeScreen';
import CategoriesScreen from '../screens/customer/CategoriesScreen';
import CartScreen from '../screens/customer/CartScreen';
import OrdersScreen from '../screens/customer/OrdersScreen';
import AccountScreen from '../screens/customer/AccountScreen';
import ProductDetailScreen from '../screens/customer/ProductDetailScreen';
import DispatchScreen from '../screens/rider/DispatchScreen';
import ActiveScreen from '../screens/rider/ActiveScreen';
import EarningsScreen from '../screens/rider/EarningsScreen';
import RiderProfileScreen from '../screens/rider/RiderProfileScreen';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';

const Stack = createNativeStackNavigator();
const CustomerTabs = createBottomTabNavigator();
const RiderTabs = createBottomTabNavigator();

function useTabOptions() {
  const { c } = useApp();
  return {
    headerShown: false,
    tabBarActiveTintColor: c.greenText,
    tabBarInactiveTintColor: c.text,
    tabBarStyle: { backgroundColor: c.tabBg, borderTopColor: c.border, height: 64, paddingTop: 6, paddingBottom: 8 },
    tabBarLabelStyle: { fontSize: 10, fontWeight: '700' },
  };
}

function CustomerTabsScreen() {
  const opts = useTabOptions();
  const { cartCount, c } = useApp();
  const icons = {
    Home: ['home-outline', 'home'],
    Categories: ['grid-outline', 'grid'],
    Cart: ['cart-outline', 'cart'],
    Orders: ['bicycle-outline', 'bicycle'],
    Account: ['person-outline', 'person'],
  };
  return (
    <CustomerTabs.Navigator
      screenOptions={({ route }) => ({
        ...opts,
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name={icons[route.name][focused ? 1 : 0]} size={21} color={color} />
        ),
      })}
    >
      <CustomerTabs.Screen name="Home" component={HomeScreen} />
      <CustomerTabs.Screen name="Categories" component={CategoriesScreen} />
      <CustomerTabs.Screen
        name="Cart"
        component={CartScreen}
        options={{
          tabBarBadge: cartCount || undefined,
          tabBarBadgeStyle: { backgroundColor: c.green, color: c.onGreen, fontSize: 10, fontWeight: '800' },
        }}
      />
      <CustomerTabs.Screen name="Orders" component={OrdersScreen} />
      <CustomerTabs.Screen name="Account" component={AccountScreen} />
    </CustomerTabs.Navigator>
  );
}

function CustomerStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Tabs" component={CustomerTabsScreen} />
      <Stack.Screen name="ProductDetail" component={ProductDetailScreen} />
    </Stack.Navigator>
  );
}

function RiderTabsScreen() {
  const opts = useTabOptions();
  const icons = {
    Dispatch: ['bicycle-outline', 'bicycle'],
    Active: ['navigate-outline', 'navigate'],
    Earnings: ['cash-outline', 'cash'],
    Profile: ['person-outline', 'person'],
  };
  return (
    <RiderTabs.Navigator
      screenOptions={({ route }) => ({
        ...opts,
        tabBarIcon: ({ focused, color }) => (
          <Ionicons name={icons[route.name][focused ? 1 : 0]} size={21} color={color} />
        ),
      })}
    >
      <RiderTabs.Screen name="Dispatch" component={DispatchScreen} />
      <RiderTabs.Screen name="Active" component={ActiveScreen} />
      <RiderTabs.Screen name="Earnings" component={EarningsScreen} />
      <RiderTabs.Screen name="Profile" component={RiderProfileScreen} />
    </RiderTabs.Navigator>
  );
}

export default function RootNavigator() {
  const { role } = useApp();
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      {role === 'auth' && <Stack.Screen name="Auth" component={AuthScreen} />}
      {role === 'rider' && <Stack.Screen name="Rider" component={RiderTabsScreen} />}
      {role === 'admin' && <Stack.Screen name="Admin" component={AdminDashboardScreen} />}
      {(role === 'customer' || !role) && <Stack.Screen name="Customer" component={CustomerStack} />}
    </Stack.Navigator>
  );
}
