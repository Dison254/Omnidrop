'use client';

import { ReactNode } from 'react';
import { AppProvider } from '@/lib/store';

export default function Providers({ children }: { children: ReactNode }) {
  return <AppProvider>{children}</AppProvider>;
}
