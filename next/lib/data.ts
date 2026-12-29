// All demo ("dummy") data lives here. Replace these with API calls when you connect your backend.

const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=80`;

export interface Product {
  id: string;
  name: string;
  sub: string;
  cat: string;
  price: number;
  old: number | null;
  badge: string;
  rating: number;
  reviews: number;
  img: string;
  desc: string;
  options: { label: string; delta: number }[] | null;
  specs: { label: string; value: string }[];
}

export const PRODUCTS: Product[] = [
  {
    id: 'buds', name: 'Pulse Pro Buds', sub: 'Wireless ANC · 30-hour USB-C case', cat: 'Audio',
    price: 169, old: 199, badge: '15% OFF', rating: 4.8, reviews: 312,
    img: img('photo-1590658268037-6bf12165a8df'),
    desc: 'Active noise cancelling earbuds with a matte-black finish, 32-hour total battery life with the USB-C case, and a low-latency mode.',
    options: null,
    specs: [
      { label: 'Driver', value: '11mm Dynamic' }, { label: 'ANC', value: 'Hybrid -42dB' },
      { label: 'Bluetooth', value: '5.4' }, { label: 'Battery', value: '32h total' },
    ],
  },
  {
    id: 'apex', name: 'Apex X16 Pro', sub: '256GB · Titanium · 120Hz OLED', cat: 'Phones',
    price: 899, old: 999, badge: '10% OFF', rating: 4.9, reviews: 214,
    img: '/images/volt/img-3.jpg',
    desc: 'Grade-5 titanium frame with a 120Hz ProMotion OLED display, 48MP triple-lens camera, and all-day battery life. Sealed OEM unit with 1-year warranty.',
    options: [
      { label: '128 GB', delta: -100 }, { label: '256 GB', delta: 0 }, { label: '512 GB', delta: 200 },
    ],
    specs: [
      { label: 'Display', value: '6.3" 120Hz' }, { label: 'Processor', value: 'A18 Pro' },
      { label: 'Camera', value: '48MP Triple' }, { label: 'Charging', value: 'USB-C 45W' },
    ],
  },
  {
    id: 'aero', name: 'AeroBook M3 14"', sub: '16GB Unified RAM · 512GB SSD', cat: 'Laptops',
    price: 1249, old: 1419, badge: '12% OFF', rating: 4.8, reviews: 126,
    img: img('photo-1517336714731-489689fd1ca8'),
    desc: 'Thin and light 14-inch laptop with 16GB unified memory, 512GB SSD and a brilliant liquid retina display.',
    options: [
      { label: '256 GB', delta: -150 }, { label: '512 GB', delta: 0 }, { label: '1 TB', delta: 300 },
    ],
    specs: [
      { label: 'Display', value: '14" Retina' }, { label: 'Chip', value: 'M3 8-core' },
      { label: 'Memory', value: '16GB Unified' }, { label: 'Battery', value: '18 hours' },
    ],
  },
  {
    id: 'chrono', name: 'Chrono S4 Watch', sub: 'Sapphire AMOLED · Dual-band GPS', cat: 'Smart',
    price: 239, old: 299, badge: '20% OFF', rating: 4.7, reviews: 158,
    img: img('photo-1523275335684-37898b6baf30'),
    desc: 'Sapphire AMOLED smartwatch with dual-band GPS, a 7-day battery and advanced health sensors.',
    options: [{ label: '40 mm', delta: -20 }, { label: '44 mm', delta: 0 }],
    specs: [
      { label: 'Display', value: 'Sapphire AMOLED' }, { label: 'GPS', value: 'Dual-band' },
      { label: 'Sensors', value: 'HR · SpO2' }, { label: 'Battery', value: '7 days' },
    ],
  },
  {
    id: 'gan', name: 'GaN 65W Bank', sub: '20,000mAh · Dual USB-C PD', cat: 'Smart',
    price: 59, old: 79, badge: '25% OFF', rating: 4.6, reviews: 97,
    img: img('photo-1609091839311-d5365f9ff1c5'),
    desc: 'Dual USB-C Power Delivery power bank that can fast-charge a laptop, phone and earbuds at once.',
    options: null,
    specs: [
      { label: 'Output', value: '65W PD' }, { label: 'Capacity', value: '20,000mAh' },
      { label: 'Ports', value: '2× USB-C' }, { label: 'Flight', value: 'Approved' },
    ],
  },
  {
    id: 'pad', name: 'VoltPad Pro', sub: 'Hall-Effect Sticks · 1000Hz Wireless', cat: 'Gaming',
    price: 79, old: null, badge: 'NEW', rating: 4.7, reviews: 64,
    img: img('photo-1592840496694-26d035b52b48'),
    desc: 'Pro wireless controller with Hall-effect sticks, 1000Hz polling and back paddles.',
    options: null,
    specs: [
      { label: 'Sticks', value: 'Hall-Effect' }, { label: 'Wireless', value: '2.4GHz' },
      { label: 'Polling', value: '1000Hz' }, { label: 'Battery', value: '40 hours' },
    ],
  },
];

export const getProduct = (id: string): Product | undefined => PRODUCTS.find((p) => p.id === id);

export const CATEGORIES: { key: string; label: string }[] = [
  { key: 'All', label: 'All Gear' },
  { key: 'Audio', label: 'Audio' },
  { key: 'Phones', label: 'Phones' },
  { key: 'Laptops', label: 'Laptops' },
  { key: 'Gaming', label: 'Gaming' },
  { key: 'Smart', label: 'Power & Smart' },
];

export const COURIER = {
  name: 'Marcus Vance',
  id: 'RDR-204',
  rating: 4.96,
  vehicle: 'E-Bike Courier',
  avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80',
};

export const RIDERS = [
  { name: 'Marcus Vance', note: 'In Transit · #VC-4829', rating: 4.96, avatar: COURIER.avatar, initials: 'MV' },
  { name: 'Elena Rostova', note: 'At Midtown Hub', rating: 4.92, avatar: null as string | null, initials: 'ER' },
  { name: 'Devon Brooks', note: 'In Transit · #VC-4831', rating: 4.89, avatar: null as string | null, initials: 'DB' },
];

export const LOW_STOCK = [
  { name: 'Pulse Pro Buds', hub: 'Downtown Hub', left: 4, productId: 'buds' },
  { name: 'GaN 65W Bank', hub: 'Midtown Hub', left: 7, productId: 'gan' },
  { name: 'VoltPad Pro', hub: 'Westside Hub', left: 3, productId: 'pad' },
];

export const stockFor = (p: Product): number =>
  LOW_STOCK.find((l) => l.productId === p.id)?.left ?? 22 + (p.price % 17);

export const WEEK_EARNINGS = [62, 88, 70, 100, 160, 135, 98];
