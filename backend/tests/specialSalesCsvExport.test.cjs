const test = require('node:test');
const assert = require('node:assert/strict');
const { execSync } = require('node:child_process');
const path = require('node:path');

// Ensure backend dist is up to date for RBAC/responsePolicy checks if needed,
// or import directly from dist after build.
const { hasPermission, requirePermission } = require('../dist/middleware/rbac');
const { projectResponse } = require('../dist/middleware/responsePolicy');

function runMiddleware(mw, user) {
  return new Promise((resolve) => {
    const req = { user };
    let statusCode = 200;
    let body = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        resolve({ nextCalled: false, statusCode, body });
      },
    };
    mw(req, res, () => resolve({ nextCalled: true, statusCode: 200, body: null }));
  });
}

test('RBAC: unauthorized user without export permission is blocked (403) on special sales export', async () => {
  const viewOnlyUser = {
    id: 'u-1',
    role: 'HEAD',
    permissions: {
      'special_sales.view': true,
      'sales.export': false,
      'reports.export_sales': false,
    },
  };

  const viewCheck = await runMiddleware(requirePermission('special_sales.view'), viewOnlyUser);
  assert.equal(viewCheck.nextCalled, true);

  const exportCheck = await runMiddleware(
    requirePermission('sales.export', 'reports.export_sales'),
    viewOnlyUser
  );
  assert.equal(exportCheck.nextCalled, false);
  assert.equal(exportCheck.statusCode, 403);
  assert.match(exportCheck.body.error, /Access denied/);
});

test('RBAC: user with special_sales.create only (no special_sales.view) is blocked (403)', async () => {
  const createOnlyUser = {
    id: 'u-2',
    role: 'MEMBER',
    permissions: {
      'special_sales.create': true,
      'special_sales.view': false,
      'sales.export': true,
    },
  };

  const viewCheck = await runMiddleware(requirePermission('special_sales.view'), createOnlyUser);
  assert.equal(viewCheck.nextCalled, false);
  assert.equal(viewCheck.statusCode, 403);
});

test('RBAC: user with special_sales.view and sales.export (or reports.export_sales) or DEVELOPER is allowed', async () => {
  const authorizedUser = {
    id: 'u-3',
    role: 'ADMIN',
    permissions: {
      'special_sales.view': true,
      'sales.export': true,
    },
  };
  const reportsExportUser = {
    id: 'u-4',
    role: 'HEAD',
    permissions: {
      'special_sales.view': true,
      'reports.export_sales': true,
    },
  };
  const developerUser = {
    id: 'u-dev',
    role: 'DEVELOPER',
    permissions: {},
  };

  for (const user of [authorizedUser, reportsExportUser, developerUser]) {
    const viewCheck = await runMiddleware(requirePermission('special_sales.view'), user);
    const exportCheck = await runMiddleware(
      requirePermission('sales.export', 'reports.export_sales'),
      user
    );
    assert.equal(viewCheck.nextCalled, true);
    assert.equal(exportCheck.nextCalled, true);
  }
});

test('ResponsePolicy: masks phone and nulls financial amounts when field permissions are absent', () => {
  const sampleSale = {
    id: 'ss-1',
    reference: 'SS-1006',
    customerName: 'Dr. Ramanpreet',
    phone: '9876543210',
    subtotal: 2000,
    discountAmount: 0,
    totalAmount: 2000,
    amountPaid: 500,
    balanceDue: 1500,
    paymentMethod: 'UPI',
  };

  const restricted = projectResponse(sampleSale, {
    canViewRevenue: false,
    canViewAmounts: false,
    canViewPaymentMethods: false,
    canViewCustomerNames: true,
    canViewCustomerPhones: false,
    canViewInventoryValuation: false,
    canViewWarehouseStock: false,
    canViewActivity: true,
  });

  assert.equal(restricted.customerName, 'Dr. Ramanpreet');
  assert.equal(restricted.phone, '98****10');
  assert.equal(restricted.totalAmount, null);
  assert.equal(restricted.amountPaid, null);
  assert.equal(restricted.balanceDue, null);
  assert.equal(restricted.paymentMethod, null);
});
