import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpecialSalesSummaryCsv,
  buildSpecialSalesDetailedCsv,
  buildSpecialSalesExportFilename,
  escapeCsvCell,
  formatProductsAndQuantities,
  sanitizeCsvText,
} from '../../frontend/src/lib/specialSalesCsv';
import type { SpecialSale } from '../../frontend/src/types';

const FULL_PERMS = {
  canViewAmounts: true,
  canViewPaymentMethods: true,
  canViewCustomerNames: true,
  canViewCustomerPhones: true,
};

function makeSale(overrides: Partial<SpecialSale> = {}): SpecialSale {
  return {
    id: 'sale-1',
    reference: 'SS-1006',
    orderNumber: 1006,
    customerName: 'Dr. Ramanpreet',
    customerCategory: 'Faculty',
    phone: '9876543210',
    department: 'Computer Science',
    notes: 'Urgent delivery',
    status: 'CONFIRMED',
    paymentStatus: 'UNPAID',
    paymentMethod: null,
    subtotal: 7395,
    discountAmount: 0,
    additionalCharges: 0,
    totalAmount: 7395,
    amountPaid: 0,
    balanceDue: 7395,
    totalUnits: 9,
    totalItems: 2,
    createdByName: 'System Developer',
    lastModifiedByName: null,
    fulfilledAt: null,
    createdAt: '2026-12-11T08:55:01.000Z',
    updatedAt: '2026-12-11T08:55:01.000Z',
    items: [
      {
        id: 'item-1',
        specialSaleId: 'sale-1',
        itemType: 'PRODUCT',
        productId: '107d54ea-f597-4747-b8ac-d1add68370ff',
        quantity: 5,
        standardPrice: 1199,
        specialPrice: 1199,
        isPriceOverridden: false,
        discountAmount: 0,
        lineTotal: 5995,
        createdAt: '2026-12-11T08:55:01.000Z',
        product: {
          id: '107d54ea-f597-4747-b8ac-d1add68370ff',
          name: 'Azure Artisan Glassware Set (With Dip Holder)',
          projectId: 'proj-1',
          project: { id: 'proj-1', name: 'Re-Kaanch', code: 'REK' },
        },
      },
      {
        id: 'item-2',
        specialSaleId: 'sale-1',
        itemType: 'PRODUCT',
        productId: 'REK-021',
        quantity: 4,
        standardPrice: 350,
        specialPrice: 350,
        isPriceOverridden: false,
        discountAmount: 0,
        lineTotal: 1400,
        createdAt: '2026-12-11T08:55:01.000Z',
        product: {
          id: 'REK-021',
          name: 'Packaging',
          projectId: 'proj-1',
          project: { id: 'proj-1', name: 'Re-Kaanch', code: 'REK' },
        },
      },
    ],
    payments: [],
    ...overrides,
  };
}

test('Filenames match Summary and Detailed naming conventions', () => {
  const dt = new Date(2026, 11, 11, 14, 30, 0);
  assert.equal(buildSpecialSalesExportFilename('summary', dt), 'Enactus_Special_Sales_Summary_2026-12-11.csv');
  assert.equal(buildSpecialSalesExportFilename('detailed', dt), 'Enactus_Special_Sales_Detailed_2026-12-11.csv');
});

test('Summary CSV exports exactly ONE row per order with combined Products & Quantities and DD/MM/YYYY dates', () => {
  const ss1006 = makeSale();
  const ss1005 = makeSale({
    id: 'sale-2',
    reference: 'SS-1005',
    orderNumber: 1005,
    subtotal: 1500,
    totalAmount: 1500,
    balanceDue: 1500,
    totalItems: 3,
    totalUnits: 3,
    items: [
      { ...makeSale().items[0], id: 'i1', productId: 'REK-001', quantity: 1, standardPrice: 600, specialPrice: 600, lineTotal: 600, product: { id: 'REK-001', name: 'Aqua Bowl', projectId: 'p1', project: { id: 'p1', name: 'Re-Kaanch', code: 'REK' } } },
      { ...makeSale().items[0], id: 'i2', productId: 'REK-002', quantity: 1, standardPrice: 800, specialPrice: 800, lineTotal: 800, product: { id: 'REK-002', name: 'Sapphire Square Glass (Set of 4)', projectId: 'p1', project: { id: 'p1', name: 'Re-Kaanch', code: 'REK' } } },
      { ...makeSale().items[1], id: 'i3', quantity: 1, standardPrice: 350, specialPrice: 100, lineTotal: 100 },
    ],
  });

  const csv = buildSpecialSalesSummaryCsv([ss1006, ss1005], FULL_PERMS);
  assert.equal(csv.startsWith('\uFEFF'), true);

  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3); // 1 header + 2 orders

  // Verify exact 23-column header order
  assert.equal(
    lines[0],
    'Special Sale Reference,Order Date,Order Time,Customer Name,Customer Phone,Customer Category,Department / Organization,Products & Quantities,Total Products,Total Units,Subtotal,Order Discount,Grand Total,Amount Paid,Outstanding Balance,Payment Method,Payment Status,Order Status,Fulfilment Status,Created By,Last Updated,Updated By,Order Notes'
  );

  // SS-1006 appears exactly once with combined products and 7395.00 grand total
  assert.match(lines[1], /^SS-1006,11\/12\/2026,\d{2}:\d{2}:\d{2},Dr\. Ramanpreet,9876543210,Faculty,Computer Science,Azure Artisan Glassware Set \(With Dip Holder\) × 5; Packaging × 4,2,9,7395\.00,0\.00,7395\.00,0\.00,7395\.00,,UNPAID,CONFIRMED,Confirmed \(Pending Fulfilment\),System Developer,11\/12\/2026 \d{2}:\d{2}:\d{2},,Urgent delivery$/);

  // SS-1005 appears exactly once with all 3 products
  assert.match(lines[2], /^SS-1005,11\/12\/2026,\d{2}:\d{2}:\d{2},Dr\. Ramanpreet,9876543210,Faculty,Computer Science,Aqua Bowl × 1; Sapphire Square Glass \(Set of 4\) × 1; Packaging × 1,3,3,1500\.00,0\.00,1500\.00,0\.00,1500\.00,,UNPAID,CONFIRMED,/);

  // No literal NaN, undefined, or null anywhere
  assert.equal(/\b(NaN|undefined|null)\b/.test(csv), false);
});

test('Detailed CSV retains one row per product line and reconciles with Summary totals', () => {
  const ss1006 = makeSale();
  const csv = buildSpecialSalesDetailedCsv([ss1006], FULL_PERMS);
  assert.equal(csv.startsWith('\uFEFF'), true);

  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3); // 1 header + 2 product lines
  assert.ok(lines[0].includes('Line Total,Order Subtotal (Order-Level),Order Discount (Order-Level),Order Grand Total (Order-Level)'));
  assert.match(lines[1], /Azure Artisan Glassware Set \(With Dip Holder\),107d54ea-f597-4747-b8ac-d1add68370ff,Re-Kaanch,5,1199\.00,1199\.00,0\.00,5995\.00,7395\.00,0\.00,7395\.00/);
  assert.match(lines[2], /Packaging,REK-021,Re-Kaanch,4,350\.00,350\.00,0\.00,1400\.00,7395\.00,0\.00,7395\.00/);

  // Reconcile line totals = 5995 + 1400 = 7395
  const lineTotalsSum = ss1006.items.reduce((sum, i) => sum + Number(i.lineTotal), 0);
  assert.equal(lineTotalsSum, Number(ss1006.totalAmount));
});

test('CSV escapes commas, quotes, newlines, prevents formula injection, and never outputs NaN/null', () => {
  assert.equal(sanitizeCsvText('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvText('+cmd'), "'+cmd");
  assert.equal(sanitizeCsvText('-1+1'), "'-1+1");
  assert.equal(sanitizeCsvText('@evil'), "'@evil");
  assert.equal(escapeCsvCell('Hello, "World"\nLine2'), '"Hello, ""World""\nLine2"');
  assert.equal(escapeCsvCell(Number.NaN, true), '');
  assert.equal(escapeCsvCell(undefined), '');
  assert.equal(escapeCsvCell(null), '');

  const injectionSale = makeSale({
    customerName: '=CMD("calc")',
    notes: 'Line 1, "quoted"\nLine 2',
  });
  const csv = buildSpecialSalesSummaryCsv([injectionSale], FULL_PERMS);
  assert.ok(csv.includes("\"'=CMD(\"\"calc\"\")\""));
  assert.ok(csv.includes('"Line 1, ""quoted""\nLine 2"'));
});

test('CSV omits restricted columns when user lacks field-level permissions', () => {
  const csv = buildSpecialSalesSummaryCsv([makeSale()], {
    canViewAmounts: false,
    canViewPaymentMethods: false,
    canViewCustomerNames: false,
    canViewCustomerPhones: false,
  });
  const [headerLine, dataLine] = csv.slice(1).split('\r\n');
  assert.equal(headerLine.includes('Customer Phone'), false);
  assert.equal(headerLine.includes('Customer Name'), false);
  assert.equal(headerLine.includes('Grand Total'), false);
  assert.equal(headerLine.includes('Payment Method'), false);
  assert.equal(dataLine.includes('9876543210'), false);
  assert.equal(dataLine.includes('Dr. Ramanpreet'), false);
});

test('Summary CSV exports all 25 orders across multiple pages as 25 data rows', () => {
  const manySales = Array.from({ length: 25 }, (_, i) =>
    makeSale({
      id: `sale-${i + 1}`,
      reference: `SS-${1001 + i}`,
    })
  );
  const csv = buildSpecialSalesSummaryCsv(manySales, FULL_PERMS);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 26); // 1 header + 25 orders
});
