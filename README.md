# Zenith Retail Order Validator

A dependency-free command-line checkout validator and pricing engine. It reads a
single JSON order from standard input, validates the cart and promotions, then
writes a JSON receipt to standard output.

## Requirements

- Node.js 20 or newer

## Run

```powershell
Get-Content .\order.json -Raw | npm start
```

The CLI also accepts piped input from other programs:

```powershell
Get-Content .\order.json -Raw | node .\src\cli.js
```

On success, the receipt is written to stdout and the process exits with code
`0`. Invalid JSON or order data is reported to stderr with a non-zero exit code;
the CLI does not emit a partial receipt.

## Order format

All prices and promotion amounts are integer cents. An order has a non-empty
`items` array; `promotions` and `promoCodes` are optional.

```json
{
  "items": [
    { "sku": "MUG", "unitPriceCents": 1299, "quantity": 2 },
    { "sku": "TEA", "unitPriceCents": 599, "quantity": 1 }
  ],
  "promotions": [
    {
      "code": "WELCOME10",
      "type": "percentage",
      "value": 10,
      "eligibleSkus": ["MUG"]
    },
    {
      "code": "TAKE500",
      "type": "fixed",
      "value": 500
    }
  ],
  "promoCodes": ["WELCOME10", "TAKE500"]
}
```

Each item requires a unique, non-empty `sku`, a non-negative safe integer
`unitPriceCents`, and a positive safe integer `quantity`. Promotion codes are
case-insensitive, unique, and must be declared in `promotions` to be applied.
Promotion `type` is `fixed` or `percentage`; `value` is a positive integer in
cents or a whole percentage from 1 through 100. If `eligibleSkus` is omitted,
the promotion applies to every item. Otherwise, each listed SKU must exist in
the cart, and at least one must match an item for an applied promotion.

Applied promotions stack in the order listed in `promoCodes`. Percentage
discounts are rounded half up to whole cents per eligible line. Fixed discounts
are capped at the eligible remaining subtotal and allocated proportionally
across eligible lines, with leftover cents assigned by largest fractional
remainder (ties follow cart order). This keeps each line non-negative and the
receipt totals consistent.

The receipt includes `subtotalCents`, `discountCents`, `totalCents`,
`appliedPromotions`, and item-level subtotals, discounts, and totals. No taxes
or shipping charges are added.

## Test

```powershell
npm test
```

