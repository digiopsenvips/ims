import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpecialSalesCsv,
  buildSpecialSalesExportFilename,
  escapeCsvCell,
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
    paymentStatus: 'PARTIALLY_PAID',
    paymentMethod: 'UPI',
    subtotal: 2000,
    discountAmount: 0,
    additionalCharges: 0,
    totalAmount: 2000,
    amountPaid: 500,
    balanceDue: 1500,
    totalUnits: 8,
    totalItems: 2,
    createdByName: 'Admin User',
    lastModifiedByName: 'Editor User',
    fulfilledAt: null,
    createdAt: '2026-12-10T10:15:30.000Z',
    updatedAt: '2026-12-10T11:00:00.000Z',
    items: [
      {
        id: 'item-1',
        specialSaleId: 'sale-1',
        itemType: 'PRODUCT',
        productId: 'UPC-001',
        quantity: 5,
        standardPrice: 120,
        specialPrice: 100,
        isPriceOverridden: true,
        discountAmount: 0,
        lineTotal: 500,
        createdAt: '2026-12-10T10:15:30.000Z',
        product: {
          id: 'UPC-001',
          name: 'Product A',
          projectId: 'proj-1',
          project: { id: 'proj-1', name: 'Project Upcycle', code: 'UPC' },
        },
      },
      {
        id: 'item-2',
        specialSaleId: 'sale-1',
        itemType: 'PRODUCT',
        productId: 'TAH-001',
        quantity: 3,
        standardPrice: 500,
        specialPrice: 500,
        isPriceOverridden: false,
        discountAmount: 0,
        lineTotal: 1500,
        createdAt: '2026-12-10T10:15:30.000Z',
        product: {
          id: 'TAH-001',
          name: 'Product B',
          projectId: 'proj-2',
          project: { id: 'proj-2', name: 'Project Taha', code: 'TAH' },
        },
      },
    ],
    payments: [],
    ...overrides,
  };
}

test('Filename matches Enactus_Special_Sales_Export_YYYY-MM-DD.csv', () => {
  const filename = buildSpecialSalesExportFilename(new Date(2026, 11, 11, 14, 30, 0));
  assert.equal(filename, 'Enactus_Special_Sales_Export_2026-12-11.csv');
});

test('CSV includes UTF-8 BOM and one row per product line for multi-product orders', () => {
  const csv = buildSpecialSalesCsv([makeSale()], FULL_PERMS);
  assert.equal(csv.startsWith('\uFEFF'), true);

  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3); // 1 header + 2 product lines

  assert.match(lines[1], /^SS-1006,.*,Dr\. Ramanpreet,9876543210,Faculty,Computer Science,Urgent delivery,Admin User,Product A,UPC-001,Project Upcycle,5,120\.00,100\.00,0\.00,500\.00,2,8,2000\.00,0\.00,2000\.00,500\.00,1500\.00,UPI,PARTIALLY_PAID,CONFIRMED,Confirmed \(Pending Fulfilment\),/);
  assert.match(lines[2], /^SS-1006,.*,Dr\. Ramanpreet,9876543210,Faculty,Computer Science,Urgent delivery,Admin User,Product B,TAH-001,Project Taha,3,500\.00,500\.00,0\.00,1500\.00,2,8,2000\.00,0\.00,2000\.00,500\.00,1500\.00,UPI,PARTIALLY_PAID,CONFIRMED,Confirmed \(Pending Fulfilment\),/);
});

test('CSV accurately represents unpaid and fully paid fulfilled orders', () => {
  const unpaid = makeSale({
    id: 'sale-unpaid',
    reference: 'SS-1007',
    status: 'DRAFT',
    paymentStatus: 'UNPAID',
    paymentMethod: null,
    totalAmount: 1500,
    amountPaid: 0,
    balanceDue: 1500,
    items: [makeSale().items[1]],
    totalItems: 1,
    totalUnits: 3,
  });

  const paidFulfilled = makeSale({
    id: 'sale-paid',
    reference: 'SS-1008',
    status: 'FULFILLED',
    paymentStatus: 'PAID',
    paymentMethod: 'BANK_TRANSFER',
    totalAmount: 500,
    amountPaid: 500,
    balanceDue: 0,
    fulfilledAt: '2026-12-11T09:00:00.000Z',
    items: [makeSale().items[0]],
    totalItems: 1,
    totalUnits: 5,
  });

  const csv = buildSpecialSalesCsv([unpaid, paidFulfilled], FULL_PERMS);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /1500\.00,0\.00,1500\.00,,UNPAID,DRAFT,Draft,/);
  assert.match(lines[2], /500\.00,500\.00,0\.00,BANK_TRANSFER,PAID,FULFILLED,Fulfilled,2026-12-11/);
});

test('CSV escapes commas, quotes, newlines and prevents formula injection', () => {
  assert.equal(sanitizeCsvText('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvText('+cmd'), "'+cmd");
  assert.equal(sanitizeCsvText('-1+1'), "'-1+1");
  assert.equal(sanitizeCsvText('@evil'), "'@evil");
  assert.equal(escapeCsvCell('Hello, "World"\nLine2'), '"Hello, ""World""\nLine2"');

  const injectionSale = makeSale({
    customerName: '=CMD("calc")',
    notes: 'Line 1, "quoted"\nLine 2',
  });
  const csv = buildSpecialSalesCsv([injectionSale], FULL_PERMS);
  assert.ok(csv.includes("'=CMD(\"\"calc\"\")") || csv.includes("\"'=CMD(\"\"calc\"\")\""));
  assert.ok(csv.includes('"Line 1, ""quoted""\nLine 2"'));
});

test('CSV omits restricted columns when user lacks field-level permissions', () => {
  const csv = buildSpecialSalesCsv([makeSale()], {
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

test('CSV exports all records across multiple pages (>20 records)', () => {
  const manySales = Array.from({ length: 25 }, (_, i) =>
    makeSale({
      id: `sale-${i + 1}`,
      reference: `SS-${1001 + i}`,
      items: [makeSale().items[0]],
      totalItems: 1,
      totalUnits: 5,
    })
  );
  const csv = buildSpecialSalesCsv(manySales, FULL_PERMS);
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines.length, 26); // 1 header + 25 orders
});
