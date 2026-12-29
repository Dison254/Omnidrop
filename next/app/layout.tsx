import type { Metadata } from 'next';
import { ReactNode } from 'react';
import './globals.css';
import Providers from './providers';

export const metadata: Metadata = {
  title: 'SparkDrop — Everyday Electronics, Delivered',
  description: 'Genuine electronics in Chuka, Kenya with KES pricing, M-Pesa, Cash on Delivery, and fast rider delivery.',
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='16' fill='%23006E1C'/%3E%3Cpath d='M18 5 9 18h6l-1 9 9-13h-6z' fill='%23FFFFFF'/%3E%3C/svg%3E",
  },
};

// Applies the saved theme before first paint so there is no dark/light flash.
const themeScript = `try{var t=localStorage.getItem('vc-theme');document.documentElement.dataset.theme=t==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;700;800&family=Rubik:wght@400;500;600;700&family=Spline+Sans+Mono:wght@600&display=swap"
          rel="stylesheet"
        />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
