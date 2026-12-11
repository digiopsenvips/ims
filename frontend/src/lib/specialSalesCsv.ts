import type { SpecialSale, SpecialSaleItem } from '../types';

export interface SpecialSalesCsvPermissions {
  canViewAmounts: boolean;
  canViewPaymentMethods: boolean;
  canViewCustomerNames: boolean;
  canViewCustomerPhones: boolean;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Prevents CSV/spreadsheet formula injection (CWE-1236) in user-entered text cells.
 */
export function sanitizeCsvText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.length === 0) return '';
  return FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
}

/**
 * Escapes a single CSV cell per RFC 4180, quoting values containing commas,
 * double quotes, or line breaks.
 */
export function escapeCsvCell(value: unknown, isNumeric = false): string {
  if (value === null || value === undefined) return '';
  if (isNumeric) {
    const num = Number(value);
    return Number.isFinite(num) ? String(value) : '';
  }
  const safe = sanitizeCsvText(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function formatLocalTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatLocalDateTime(iso: string | null | undefined): string {
  const date = formatLocalDate(iso);
  const time = formatLocalTime(iso);
  if (!date) return '';
  return time ? `${date} ${time}` : date;
}

function formatCurrency(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  return num.toFixed(2);
}

function getFulfilmentStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'FULFILLED':
      return 'Fulfilled';
    case 'CONFIRMED':
      return 'Confirmed (Pending Fulfilment)';
    case 'CANCELLED':
      return 'Cancelled';
    case 'DRAFT':
      return 'Draft';
    default:
      return status || '';
  }
}

function resolveItemFields(item: SpecialSaleItem | null): {
  productName: string;
  productSku: string;
  projectName: string;
  quantity: string;
  standardPrice: string;
  specialPrice: string;
  itemDiscount: string;
  lineTotal: string;
} {
  if (!item) {
    return {
      productName: '',
      productSku: '',
      projectName: '',
      quantity: '',
      standardPrice: '',
      specialPrice: '',
      itemDiscount: '',
      lineTotal: '',
    };
  }

  const isCombo = item.itemType === 'COMBO' || (!item.productId && Boolean(item.comboId));
  const productName = isCombo
    ? (item.comboName || item.combo?.name || 'Combo')
    : (item.product?.name || '');
  const productSku = isCombo
    ? (item.comboId || item.combo?.id || '')
    : (item.productId || item.product?.id || '');
  const projectName = isCombo
    ? (item.combo?.project?.name || (Array.isArray(item.components) && item.components[0]?.project) || '')
    : (item.product?.project?.name || '');

  return {
    productName,
    productSku,
    projectName,
    quantity: String(item.quantity ?? 0),
    standardPrice: formatCurrency(item.standardPrice),
    specialPrice: formatCurrency(item.specialPrice),
    itemDiscount: formatCurrency(item.discountAmount),
    lineTotal: formatCurrency(item.lineTotal),
  };
}

export function buildSpecialSalesExportFilename(now: Date = new Date()): string {
  const datePart = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  return `Enactus_Special_Sales_Export_${datePart}.csv`;
}

/**
 * Generates a UTF-8 BOM CSV string with one row per product line, repeating
 * order-level details and respecting field-level permissions.
 */
export function buildSpecialSalesCsv(
  sales: SpecialSale[],
  permissions: SpecialSalesCsvPermissions
): string {
  const headers: string[] = [
    'Special Sale Reference',
    'Order Date',
    'Order Time',
    ...(permissions.canViewCustomerNames ? ['Customer Name'] : []),
    ...(permissions.canViewCustomerPhones ? ['Customer Phone'] : []),
    'Customer Category',
    'Department / Organization',
    'Order Notes',
    'Created By',
    'Product Name',
    'Product ID / SKU',
    'Project',
    'Quantity',
    ...(permissions.canViewAmounts
      ? [
          'Standard Unit Price (INR)',
          'Special Unit Price (INR)',
          'Item Discount (INR)',
          'Line Total (INR)',
        ]
      : []),
    'Total Products',
    'Total Units',
    ...(permissions.canViewAmounts
      ? [
          'Subtotal (INR)',
          'Order Discount (INR)',
          'Grand Total (INR)',
          'Amount Paid (INR)',
          'Outstanding Balance (INR)',
        ]
      : []),
    ...(permissions.canViewPaymentMethods ? ['Payment Method'] : []),
    'Payment Status',
    'Order Status',
    'Fulfilment Status',
    'Completion Date',
    'Last Updated',
    'Updated By',
  ];

  const rows: string[] = [headers.map(h => escapeCsvCell(h)).join(',')];

  for (const sale of sales) {
    const items: Array<SpecialSaleItem | null> =
      Array.isArray(sale.items) && sale.items.length > 0 ? sale.items : [null];

    const orderDate = formatLocalDate(sale.createdAt);
    const orderTime = formatLocalTime(sale.createdAt);
    const completionDate = formatLocalDateTime(sale.fulfilledAt);
    const lastUpdated = formatLocalDateTime(sale.updatedAt);
    const totalProducts = sale.totalItems ?? (Array.isArray(sale.items) ? sale.items.length : 0);
    const totalUnits = sale.totalUnits ?? 0;

    for (const item of items) {
      const itemFields = resolveItemFields(item);
      const cells: string[] = [
        escapeCsvCell(sale.reference),
        escapeCsvCell(orderDate),
        escapeCsvCell(orderTime),
        ...(permissions.canViewCustomerNames ? [escapeCsvCell(sale.customerName || '')] : []),
        ...(permissions.canViewCustomerPhones ? [escapeCsvCell(sale.phone || '')] : []),
        escapeCsvCell(sale.customerCategory || ''),
        escapeCsvCell(sale.department || ''),
        escapeCsvCell(sale.notes || ''),
        escapeCsvCell(sale.createdByName || ''),
        escapeCsvCell(itemFields.productName),
        escapeCsvCell(itemFields.productSku),
        escapeCsvCell(itemFields.projectName),
        escapeCsvCell(itemFields.quantity, true),
        ...(permissions.canViewAmounts
          ? [
              escapeCsvCell(itemFields.standardPrice, true),
              escapeCsvCell(itemFields.specialPrice, true),
              escapeCsvCell(itemFields.itemDiscount, true),
              escapeCsvCell(itemFields.lineTotal, true),
            ]
          : []),
        escapeCsvCell(totalProducts, true),
        escapeCsvCell(totalUnits, true),
        ...(permissions.canViewAmounts
          ? [
              escapeCsvCell(formatCurrency(sale.subtotal), true),
              escapeCsvCell(formatCurrency(sale.discountAmount), true),
              escapeCsvCell(formatCurrency(sale.totalAmount), true),
              escapeCsvCell(formatCurrency(sale.amountPaid), true),
              escapeCsvCell(formatCurrency(sale.balanceDue), true),
            ]
          : []),
        ...(permissions.canViewPaymentMethods ? [escapeCsvCell(sale.paymentMethod || '')] : []),
        escapeCsvCell(sale.paymentStatus || ''),
        escapeCsvCell(sale.status || ''),
        escapeCsvCell(getFulfilmentStatusLabel(sale.status)),
        escapeCsvCell(completionDate),
        escapeCsvCell(lastUpdated),
        escapeCsvCell(sale.lastModifiedByName || ''),
      ];

      rows.push(cells.join(','));
    }
  }

  return '\uFEFF' + rows.join('\r\n');
}
