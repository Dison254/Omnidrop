const img = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=700&q=80`;

export const PRODUCTS = [
  {
    id: 'buds',
    name: 'Pulse Pro Buds',
    sub: 'ANC · 32h Battery',
    cat: 'Audio',
    price: 169,
    old: 199,
    badge: '15% OFF',
    rating: 4.8,
    reviews: 312,
    img: img('photo-1590658268037-6bf12165a8df'),
    desc: 'Active noise cancelling earbuds with a matte-black finish, 32-hour total battery life with the USB-C case, and low-latency mode.',
    options: null,
    specs: [
      { icon: 'volume-high-outline', label: 'Driver', value: '11mm Dynamic' },
      { icon: 'hardware-chip-outline', label: 'ANC', value: 'Hybrid -42dB' },
      { icon: 'bluetooth-outline', label: 'Bluetooth', value: '5.4' },
      { icon: 'battery-charging-outline', label: 'Battery', value: '32h total' },
    ],
  },
  {
    id: 'apex',
    name: 'Apex X16 Pro',
    sub: '256GB · Titanium',
    cat: 'Phones',
    price: 899,
    old: 999,
    badge: '10% OFF',
    rating: 4.9,
    reviews: 214,
    img: img('photo-1511707171634-5f897ff02aa9'),
    desc: 'Grade-5 titanium frame with a 120Hz ProMotion OLED display, 48MP triple-lens camera, and all-day battery life. Sealed OEM unit with 1-year warranty.',
    options: [
      { label: '128 GB', delta: -100 },
      { label: '256 GB', delta: 0 },
      { label: '512 GB', delta: 200 },
    ],
    specs: [
      { icon: 'phone-portrait-outline', label: 'Display', value: '6.3" 120Hz' },
      { icon: 'hardware-chip-outline', label: 'Processor', value: 'A18 Pro' },
      { icon: 'camera-outline', label: 'Camera', value: '48MP Triple' },
      { icon: 'battery-charging-outline', label: 'Charging', value: 'USB-C 45W' },
    ],
  },
  {
    id: 'chrono',
    name: 'Chrono S4 Watch',
    sub: '44mm · GPS',
    cat: 'Smart',
    price: 239,
    old: 299,
    badge: '20% OFF',
    rating: 4.7,
    reviews: 158,
    img: img('photo-1523275335684-37898b6baf30'),
    desc: 'Sapphire AMOLED smartwatch with dual-band GPS, 7-day battery and advanced health sensors.',
    options: [
      { label: '40 mm', delta: -20 },
      { label: '44 mm', delta: 0 },
    ],
    specs: [
      { icon: 'watch-outline', label: 'Display', value: 'Sapphire AMOLED' },
      { icon: 'navigate-outline', label: 'GPS', value: 'Dual-band' },
      { icon: 'heart-outline', label: 'Sensors', value: 'HR · SpO2' },
      { icon: 'battery-charging-outline', label: 'Battery', value: '7 days' },
    ],
  },
  {
    id: 'gan',
    name: 'GaN 65W Bank',
    sub: '20,000mAh · USB-C',
    cat: 'Smart',
    price: 59,
    old: 79,
    badge: '25% OFF',
    rating: 4.6,
    reviews: 97,
    img: img('photo-1609091839311-d5365f9ff1c5'),
    desc: 'Dual USB-C Power Delivery power bank that can fast-charge a laptop, phone and earbuds at once.',
    options: null,
    specs: [
      { icon: 'flash-outline', label: 'Output', value: '65W PD' },
      { icon: 'battery-full-outline', label: 'Capacity', value: '20,000mAh' },
      { icon: 'git-network-outline', label: 'Ports', value: '2× USB-C' },
      { icon: 'airplane-outline', label: 'Flight', value: 'Approved' },
    ],
  },
  {
    id: 'aero',
    name: 'AeroBook M3 14"',
    sub: '16GB · 512GB SSD',
    cat: 'Laptops',
    price: 1249,
    old: 1419,
    badge: '12% OFF',
    rating: 4.8,
    reviews: 126,
    img: img('photo-1517336714731-489689fd1ca8'),
    desc: 'Thin and light 14-inch laptop with 16GB unified memory, 512GB SSD and a brilliant liquid retina display.',
    options: [
      { label: '256 GB', delta: -150 },
      { label: '512 GB', delta: 0 },
      { label: '1 TB', delta: 300 },
    ],
    specs: [
      { icon: 'laptop-outline', label: 'Display', value: '14" Retina' },
      { icon: 'hardware-chip-outline', label: 'Chip', value: 'M3 8-core' },
      { icon: 'albums-outline', label: 'Memory', value: '16GB Unified' },
      { icon: 'battery-charging-outline', label: 'Battery', value: '18 hours' },
    ],
  },
  {
    id: 'pad',
    name: 'VoltPad Pro',
    sub: 'Hall-Effect · 2.4GHz',
    cat: 'Gaming',
    price: 79,
    old: null,
    badge: 'NEW',
    rating: 4.7,
    reviews: 64,
    img: img('photo-1592840496694-26d035b52b48'),
    desc: 'Pro wireless controller with Hall-effect sticks, 1000Hz polling and back paddles.',
    options: null,
    specs: [
      { icon: 'game-controller-outline', label: 'Sticks', value: 'Hall-Effect' },
      { icon: 'wifi-outline', label: 'Wireless', value: '2.4GHz' },
      { icon: 'speedometer-outline', label: 'Polling', value: '1000Hz' },
      { icon: 'battery-charging-outline', label: 'Battery', value: '40 hours' },
    ],
  },
];

export const getProduct = (id) => PRODUCTS.find((p) => p.id === id);

export const CATEGORIES = [
  { key: 'Phones', icon: 'phone-portrait-outline' },
  { key: 'Laptops', icon: 'laptop-outline' },
  { key: 'Audio', icon: 'headset-outline' },
  { key: 'Gaming', icon: 'game-controller-outline' },
  { key: 'Smart', icon: 'watch-outline' },
];

export const COURIER = {
  name: 'Marcus Vance',
  id: 'RDR-204',
  rating: 4.96,
  vehicle: 'E-Bike Courier',
  avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
};

export const PAST_ORDERS = [
  { id: 'VC-4790', title: 'Chrono S4 Watch', meta: 'Dec 14 · Delivered', total: 239, img: getProduct('chrono').img },
  { id: 'VC-4741', title: 'VoltPad Pro', meta: 'Dec 02 · Delivered', total: 79, img: getProduct('pad').img },
];

export const ADMIN_ORDERS = [
  { id: 'VC-4829', customer: 'Alex Rivera', items: 'Pulse Pro Buds, GaN Bank', rider: 'Marcus Vance', status: 'In Transit', total: 228 },
  { id: 'VC-4834', customer: 'Jordan Lee', items: 'Apex X16 Pro (256GB)', rider: null, status: 'Pending', total: 1099 },
  { id: 'VC-4833', customer: 'Priya Patel', items: 'AeroBook M3 14"', rider: 'Elena Rostova', status: 'Ready', total: 1499 },
  { id: 'VC-4831', customer: 'Samira Khan', items: 'Chrono S4 Watch', rider: 'Devon Brooks', status: 'In Transit', total: 349 },
  { id: 'VC-4830', customer: 'Lucas Meyer', items: 'VoltPad Pro', rider: 'Marcus Vance', status: 'Delivered', total: 79 },
];

export const ADMIN_RIDERS = [
  { name: 'Marcus Vance', note: 'In Transit · #VC-4829', rating: 4.96, avatar: COURIER.avatar },
  { name: 'Elena Rostova', note: 'At Midtown Hub', rating: 4.92, initials: 'ER' },
  { name: 'Devon Brooks', note: 'In Transit · #VC-4831', rating: 4.89, initials: 'DB' },
];

export const LOW_STOCK = [
  { name: 'Pulse Pro Buds', hub: 'Downtown Hub', left: 4, img: getProduct('buds').img },
  { name: 'GaN 65W Bank', hub: 'Midtown Hub', left: 7, img: getProduct('gan').img },
  { name: 'VoltPad Pro', hub: 'Westside Hub', left: 3, img: getProduct('pad').img },
];

export const WEEK_EARNINGS = [
  { d: 'M', v: 62 },
  { d: 'T', v: 88 },
  { d: 'W', v: 70 },
  { d: 'T', v: 100 },
  { d: 'F', v: 160 },
  { d: 'S', v: 135 },
  { d: 'S', v: 98 },
];
