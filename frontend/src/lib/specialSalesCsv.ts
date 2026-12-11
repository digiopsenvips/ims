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
 * double quotes, or line breaks. Never emits literal NaN/undefined/null.
 */
export function escapeCsvCell(value: unknown, isNumeric = false): string {
  if (value === null || value === undefined) return '';
  if (isNumeric) {
    if (value === '') return '';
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

/**
 * Formats an ISO timestamp as DD/MM/YYYY in local time.
 */
export function formatLocalDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/**
 * Formats an ISO timestamp as HH:mm:ss in local time.
 */
export function formatLocalTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/**
 * Formats an ISO timestamp as DD/MM/YYYY HH:mm:ss in local time.
 */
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

function resolveItemName(item: SpecialSaleItem): string {
  const isCombo = item.itemType === 'COMBO' || (!item.productId && Boolean(item.comboId));
  return isCombo
    ? (item.comboName || item.combo?.name || 'Combo')
    : (item.product?.name || '');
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
  const productName = resolveItemName(item);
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
    quantity: Number.isFinite(Number(item.quantity)) ? String(item.quantity) : '',
    standardPrice: formatCurrency(item.standardPrice),
    specialPrice: formatCurrency(item.specialPrice),
    itemDiscount: formatCurrency(item.discountAmount),
    lineTotal: formatCurrency(item.lineTotal),
  };
}

/**
 * Combines all products/combos in an order into a single readable summary string,
 * e.g. "Azure Artisan Glassware Set × 5; Packaging × 4".
 */
export function formatProductsAndQuantities(items: SpecialSaleItem[] | undefined): string {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .map(item => {
      const name = resolveItemName(item) || item.productId || item.comboId || 'Item';
      const qty = Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 0;
      return `${name} × ${qty}`;
    })
    .join('; ');
}

export function buildSpecialSalesExportFilename(
  variant: 'summary' | 'detailed' = 'summary',
  now: Date = new Date()
): string {
  const datePart = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  return variant === 'detailed'
    ? `Enactus_Special_Sales_Detailed_${datePart}.csv`
    : `Enactus_Special_Sales_Summary_${datePart}.csv`;
}

/**
 * Default Summary Export:
 * Generates a UTF-8 BOM CSV string with exactly ONE row per Special Sale order,
 * matching the Special Sales audit table.
 */
export function buildSpecialSalesSummaryCsv(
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
    'Products & Quantities',
    'Total Products',
    'Total Units',
    ...(permissions.canViewAmounts
      ? [
          'Subtotal',
          'Order Discount',
          'Grand Total',
          'Amount Paid',
          'Outstanding Balance',
        ]
      : []),
    ...(permissions.canViewPaymentMethods ? ['Payment Method'] : []),
    'Payment Status',
    'Order Status',
    'Fulfilment Status',
    'Created By',
    'Last Updated',
    'Updated By',
    'Order Notes',
  ];

  const rows: string[] = [headers.map(h => escapeCsvCell(h)).join(',')];

  for (const sale of sales) {
    const orderDate = formatLocalDate(sale.createdAt);
    const orderTime = formatLocalTime(sale.createdAt);
    const lastUpdated = formatLocalDateTime(sale.updatedAt);
    const totalProducts = sale.totalItems ?? (Array.isArray(sale.items) ? sale.items.length : 0);
    const totalUnits = sale.totalUnits ?? 0;

    const cells: string[] = [
      escapeCsvCell(sale.reference),
      escapeCsvCell(orderDate),
      escapeCsvCell(orderTime),
      ...(permissions.canViewCustomerNames ? [escapeCsvCell(sale.customerName || '')] : []),
      ...(permissions.canViewCustomerPhones ? [escapeCsvCell(sale.phone || '')] : []),
      escapeCsvCell(sale.customerCategory || ''),
      escapeCsvCell(sale.department || ''),
      escapeCsvCell(formatProductsAndQuantities(sale.items)),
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
      escapeCsvCell(sale.createdByName || ''),
      escapeCsvCell(lastUpdated),
      escapeCsvCell(sale.lastModifiedByName || ''),
      escapeCsvCell(sale.notes || ''),
    ];

    rows.push(cells.join(','));
  }

  return '\uFEFF' + rows.join('\r\n');
}

/**
 * Detailed Item-Level Export:
 * Generates a UTF-8 BOM CSV string with one row per product line, clearly
 * distinguishing order-level totals from line-level totals.
 */
export function buildSpecialSalesDetailedCsv(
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
    'Product Name',
    'Product ID / SKU',
    'Project',
    'Quantity',
    ...(permissions.canViewAmounts
      ? [
          'Standard Unit Price',
          'Special Unit Price',
          'Item Discount',
          'Line Total',
          'Order Subtotal (Order-Level)',
          'Order Discount (Order-Level)',
          'Order Grand Total (Order-Level)',
          'Order Amount Paid (Order-Level)',
          'Order Outstanding Balance (Order-Level)',
        ]
      : []),
    ...(permissions.canViewPaymentMethods ? ['Payment Method'] : []),
    'Payment Status',
    'Order Status',
    'Fulfilment Status',
    'Completion Date',
    'Created By',
    'Last Updated',
    'Updated By',
    'Order Notes',
  ];

  const rows: string[] = [headers.map(h => escapeCsvCell(h)).join(',')];

  for (const sale of sales) {
    const items: Array<SpecialSaleItem | null> =
      Array.isArray(sale.items) && sale.items.length > 0 ? sale.items : [null];

    const orderDate = formatLocalDate(sale.createdAt);
    const orderTime = formatLocalTime(sale.createdAt);
    const completionDate = formatLocalDateTime(sale.fulfilledAt);
    const lastUpdated = formatLocalDateTime(sale.updatedAt);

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
        escapeCsvCell(sale.createdByName || ''),
        escapeCsvCell(lastUpdated),
        escapeCsvCell(sale.lastModifiedByName || ''),
        escapeCsvCell(sale.notes || ''),
      ];

      rows.push(cells.join(','));
    }
  }

  return '\uFEFF' + rows.join('\r\n');
}
