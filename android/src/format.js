// Currency & status formatting aligned with SparkDrop PRD (Chuka, Kenya · KES)

export function formatMinorKES(minor, showDecimals = false) {
  const shillings = Number(minor || 0) / 100;
  return (
    'KSh ' +
    shillings.toLocaleString('en-KE', {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    })
  );
}

export function formatKES(amount, showDecimals = false) {
  return (
    'KSh ' +
    Number(amount || 0).toLocaleString('en-KE', {
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    })
  );
}

export const minorToKES = (minor) => Math.round(Number(minor || 0)) / 100;
export const kesToMinor = (kes) => Math.round(Number(kes || 0) * 100);

export const ORDER_STATUS_LABEL = {
  pending_confirmation: 'Pending Confirmation',
  confirmed: 'Confirmed',
  processing: 'Processing',
  ready_for_dispatch: 'Ready for Dispatch',
  rider_assigned: 'Rider Assigned',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function orderStatusLabel(status) {
  return ORDER_STATUS_LABEL[status] || String(status || '').replace(/_/g, ' ');
}

export function orderStatusStep(status) {
  if (status === 'delivered') return 2;
  if (status === 'rider_assigned' || status === 'out_for_delivery') return 1;
  return 0;
}
