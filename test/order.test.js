import test from "node:test";
import assert from "node:assert/strict";
import { calculateOrder, OrderValidationError } from "../src/order.js";

test("calculates an order without promotions", () => {
  const result = calculateOrder({
    items: [
      { sku: "BOOK", unitPriceCents: 1299, quantity: 2 },
      { sku: "PEN", unitPriceCents: 250, quantity: 1 },
    ],
  });

  assert.equal(result.subtotalCents, 2848);
  assert.equal(result.discountCents, 0);
  assert.equal(result.totalCents, 2848);
});

test("applies percentage promotions only to eligible items and rounds half up", () => {
  const result = calculateOrder({
    items: [
      { sku: "A", unitPriceCents: 105, quantity: 1 },
      { sku: "B", unitPriceCents: 1000, quantity: 1 },
    ],
    promotions: [
      { code: "half", type: "percentage", value: 50, eligibleSkus: ["A"] },
    ],
    promoCodes: ["HALF"],
  });

  assert.equal(result.discountCents, 53);
  assert.equal(result.totalCents, 1052);
  assert.deepEqual(result.appliedPromotions, [{ code: "HALF", discountCents: 53 }]);
  assert.deepEqual(
    result.items.map(({ sku, discountCents, totalCents }) => ({
      sku,
      discountCents,
      totalCents,
    })),
    [
      { sku: "A", discountCents: 53, totalCents: 52 },
      { sku: "B", discountCents: 0, totalCents: 1000 },
    ],
  );
});

test("caps fixed promotions and allocates them proportionally across eligible items", () => {
  const result = calculateOrder({
    items: [
      { sku: "A", unitPriceCents: 100, quantity: 1 },
      { sku: "B", unitPriceCents: 200, quantity: 1 },
      { sku: "C", unitPriceCents: 500, quantity: 1 },
    ],
    promotions: [
      { code: "TAKE5", type: "fixed", value: 500, eligibleSkus: ["A", "B"] },
    ],
    promoCodes: ["TAKE5"],
  });

  assert.equal(result.discountCents, 300);
  assert.equal(result.totalCents, 500);
  assert.deepEqual(
    result.items.map(({ sku, discountCents }) => ({ sku, discountCents })),
    [
      { sku: "A", discountCents: 100 },
      { sku: "B", discountCents: 200 },
      { sku: "C", discountCents: 0 },
    ],
  );
});

test("handles a fixed promotion on an eligible zero-priced item", () => {
  const result = calculateOrder({
    items: [{ sku: "FREE", unitPriceCents: 0, quantity: 1 }],
    promotions: [
      { code: "TAKE5", type: "fixed", value: 500, eligibleSkus: ["FREE"] },
    ],
    promoCodes: ["TAKE5"],
  });

  assert.equal(result.discountCents, 0);
  assert.equal(result.totalCents, 0);
});

test("stacks promotions in the order they are applied", () => {
  const result = calculateOrder({
    items: [{ sku: "A", unitPriceCents: 1000, quantity: 1 }],
    promotions: [
      { code: "TEN", type: "percentage", value: 10 },
      { code: "HUNDRED", type: "fixed", value: 101 },
    ],
    promoCodes: ["TEN", "HUNDRED"],
  });

  assert.equal(result.discountCents, 201);
  assert.equal(result.totalCents, 799);
});

test("reports invalid input and ineligible promotion codes", () => {
  assert.throws(
    () =>
      calculateOrder({
        items: [{ sku: "A", unitPriceCents: -1, quantity: 0 }],
        promotions: [
          { code: "SAVE", type: "percentage", value: 10, eligibleSkus: ["MISSING"] },
        ],
        promoCodes: ["UNKNOWN", "SAVE"],
      }),
    (error) => {
      assert.ok(error instanceof OrderValidationError);
      assert.ok(error.issues.some((issue) => issue.includes("unitPriceCents")));
      assert.ok(error.issues.some((issue) => issue.includes("quantity")));
      assert.ok(error.issues.some((issue) => issue.includes("unknown promotion")));
      assert.ok(error.issues.some((issue) => issue.includes("unknown SKU")));
      return true;
    },
  );
});

test("rejects orders whose subtotal exceeds the safe integer range", () => {
  assert.throws(
    () =>
      calculateOrder({
        items: [{ sku: "A", unitPriceCents: Number.MAX_SAFE_INTEGER, quantity: 2 }],
      }),
    (error) =>
      error instanceof OrderValidationError &&
      error.issues.some((issue) => issue.includes("lineSubtotalCents")),
  );
});
