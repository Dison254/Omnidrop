import { ReactNode } from 'react';
import RiderShell from '@/components/RiderShell';

export default function RiderLayout({ children }: { children: ReactNode }) {
  return <RiderShell>{children}</RiderShell>;
}
