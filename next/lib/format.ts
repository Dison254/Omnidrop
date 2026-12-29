/**
 * Currency & status formatting helpers aligned with the SparkDrop PRD:
 * - Currency: Kenyan Shillings (KES)
 * - Backend stores all monetary values as integer minor units (KES cents): KSh 35,000 = 3500000
 */

export const DEFAULT_TOWN = process.env.NEXT_PUBLIC_DEFAULT_TOWN || 'Chuka';
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'SparkDrop';

/** Formats integer minor units (KES cents) from the Go backend, e.g. 3500000 -> "KSh 35,000" */
export function formatMinorKES(minor: number, showDecimals = false): string {
  const shillings = Number(minor || 0) / 100;
  return (
    'KSh ' +
    shillings.toLocaleString('en-KE', {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    })
  );
}

/** Formats major KES shilling amounts, e.g. 35000 -> "KSh 35,000" */
export function formatKES(amount: number, showDecimals = false): string {
  return (
    'KSh ' +
    Number(amount || 0).toLocaleString('en-KE', {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    })
  );
}

/** Converts backend integer minor units (KES cents) to major KES shillings. */
export const minorToKES = (minor: number): number => Math.round(Number(minor || 0)) / 100;

/** Converts major KES shillings to backend integer minor units (KES cents). */
export const kesToMinor = (kes: number): number => Math.round(Number(kes || 0) * 100);

export type BackendOrderStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'processing'
  | 'ready_for_dispatch'
  | 'rider_assigned'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export const ORDER_STATUS_LABEL: Record<BackendOrderStatus, string> = {
  pending_confirmation: 'Pending Confirmation',
  confirmed: 'Confirmed',
  processing: 'Processing',
  ready_for_dispatch: 'Ready for Dispatch',
  rider_assigned: 'Rider Assigned',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABEL[status as BackendOrderStatus] ?? status.replace(/_/g, ' ');
}

export function orderStatusStep(status: string): 0 | 1 | 2 {
  switch (status) {
    case 'delivered':
      return 2;
    case 'rider_assigned':
    case 'out_for_delivery':
      return 1;
    default:
      return 0;
  }
}

export function paymentMethodLabel(method: string): string {
  if (method === 'mpesa') return 'M-Pesa STK Push';
  if (method === 'cod') return 'Cash on Delivery';
  return method;
}
