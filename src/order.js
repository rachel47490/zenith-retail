const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const PROMO_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,31}$/;

export class OrderValidationError extends Error {
  constructor(issues) {
    super("Order validation failed");
    this.name = "OrderValidationError";
    this.issues = issues;
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function recordAt(value, path, issues) {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return false;
  }
  return true;
}

function checkKeys(value, allowedKeys, path, issues) {
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) {
      issues.push(`${path}.${key} is not supported`);
    }
  }
}

function isPositiveSafeInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function normalizeCode(value) {
  return value.trim().toUpperCase();
}

function toSafeNumber(value, path, issues) {
  if (value > MAX_SAFE_BIGINT) {
    issues.push(`${path} exceeds the maximum safe integer`);
    return null;
  }
  return Number(value);
}

function validateOrder(input) {
  const issues = [];
  if (!recordAt(input, "order", issues)) {
    throw new OrderValidationError(issues);
  }

  checkKeys(input, new Set(["items", "promotions", "promoCodes"]), "order", issues);

  if (!Array.isArray(input.items) || input.items.length === 0) {
    issues.push("items must be a non-empty array");
  }

  const items = [];
  const itemSkus = new Set();
  if (Array.isArray(input.items)) {
    input.items.forEach((item, index) => {
      const path = `items[${index}]`;
      if (!recordAt(item, path, issues)) {
        return;
      }
      checkKeys(item, new Set(["sku", "unitPriceCents", "quantity"]), path, issues);

      const sku = typeof item.sku === "string" ? item.sku.trim() : "";
      if (sku.length === 0 || sku.length > 100) {
        issues.push(`${path}.sku must be a non-empty string of at most 100 characters`);
      } else if (itemSkus.has(sku)) {
        issues.push(`${path}.sku duplicates "${sku}"`);
      } else {
        itemSkus.add(sku);
      }

      if (!isNonNegativeSafeInteger(item.unitPriceCents)) {
        issues.push(`${path}.unitPriceCents must be a non-negative safe integer`);
      }
      if (!isPositiveSafeInteger(item.quantity)) {
        issues.push(`${path}.quantity must be a positive safe integer`);
      }

      if (
        sku.length > 0 &&
        sku.length <= 100 &&
        isNonNegativeSafeInteger(item.unitPriceCents) &&
        isPositiveSafeInteger(item.quantity)
      ) {
        items.push({
          sku,
          unitPriceCents: item.unitPriceCents,
          quantity: item.quantity,
          index,
        });
      }
    });
  }

  const promotionInput = input.promotions === undefined ? [] : input.promotions;
  if (!Array.isArray(promotionInput)) {
    issues.push("promotions must be an array");
  }

  const promotions = new Map();
  if (Array.isArray(promotionInput)) {
    promotionInput.forEach((promotion, index) => {
      const path = `promotions[${index}]`;
      if (!recordAt(promotion, path, issues)) {
        return;
      }
      checkKeys(
        promotion,
        new Set(["code", "type", "value", "eligibleSkus"]),
        path,
        issues,
      );

      const rawCode = typeof promotion.code === "string" ? promotion.code.trim() : "";
      const code = rawCode ? normalizeCode(rawCode) : "";
      if (!PROMO_CODE_PATTERN.test(code)) {
        issues.push(`${path}.code must be 1-32 letters, digits, underscores, or hyphens`);
      } else if (promotions.has(code)) {
        issues.push(`${path}.code duplicates "${code}"`);
      }

      if (promotion.type !== "fixed" && promotion.type !== "percentage") {
        issues.push(`${path}.type must be "fixed" or "percentage"`);
      }
      if (!isPositiveSafeInteger(promotion.value)) {
        issues.push(`${path}.value must be a positive safe integer`);
      } else if (promotion.type === "percentage" && promotion.value > 100) {
        issues.push(`${path}.value must not exceed 100 for a percentage promotion`);
      }

      let eligibleSkus;
      if (promotion.eligibleSkus !== undefined) {
        if (!Array.isArray(promotion.eligibleSkus) || promotion.eligibleSkus.length === 0) {
          issues.push(`${path}.eligibleSkus must be a non-empty array when provided`);
        } else {
          eligibleSkus = new Set();
          promotion.eligibleSkus.forEach((eligibleSku, skuIndex) => {
            if (typeof eligibleSku !== "string" || eligibleSku.trim().length === 0) {
              issues.push(`${path}.eligibleSkus[${skuIndex}] must be a non-empty string`);
              return;
            }
            const trimmedSku = eligibleSku.trim();
            if (eligibleSkus.has(trimmedSku)) {
              issues.push(`${path}.eligibleSkus[${skuIndex}] duplicates "${trimmedSku}"`);
            }
            eligibleSkus.add(trimmedSku);
          });
        }
      }

      if (
        code &&
        PROMO_CODE_PATTERN.test(code) &&
        !promotions.has(code) &&
        (promotion.type === "fixed" || promotion.type === "percentage") &&
        isPositiveSafeInteger(promotion.value) &&
        !(promotion.type === "percentage" && promotion.value > 100) &&
        (eligibleSkus === undefined || eligibleSkus.size > 0)
      ) {
        promotions.set(code, {
          code,
          type: promotion.type,
          value: promotion.value,
          eligibleSkus,
          path,
        });
      }
    });
  }

  const promoCodeInput = input.promoCodes === undefined ? [] : input.promoCodes;
  if (!Array.isArray(promoCodeInput)) {
    issues.push("promoCodes must be an array");
  }

  const appliedCodes = [];
  const appliedCodeSet = new Set();
  if (Array.isArray(promoCodeInput)) {
    promoCodeInput.forEach((rawCode, index) => {
      const path = `promoCodes[${index}]`;
      if (typeof rawCode !== "string" || rawCode.trim().length === 0) {
        issues.push(`${path} must be a non-empty string`);
        return;
      }
      const code = normalizeCode(rawCode);
      if (!PROMO_CODE_PATTERN.test(code)) {
        issues.push(`${path} must be 1-32 letters, digits, underscores, or hyphens`);
      } else if (appliedCodeSet.has(code)) {
        issues.push(`${path} duplicates "${code}"`);
      } else if (!promotions.has(code)) {
        issues.push(`${path} refers to unknown promotion "${code}"`);
      } else {
        appliedCodeSet.add(code);
        appliedCodes.push(code);
      }
    });
  }

  for (const promotion of promotions.values()) {
    if (promotion.eligibleSkus) {
      for (const sku of promotion.eligibleSkus) {
        if (!itemSkus.has(sku)) {
          issues.push(`${promotion.path}.eligibleSkus includes unknown SKU "${sku}"`);
        }
      }
    }
  }

  for (const code of appliedCodes) {
    const promotion = promotions.get(code);
    if (
      promotion &&
      promotion.eligibleSkus &&
      !items.some((item) => promotion.eligibleSkus.has(item.sku))
    ) {
      issues.push(`promotion "${code}" does not apply to any item in the order`);
    }
  }

  const lineAmounts = [];
  let subtotalCents = 0n;
  for (const item of items) {
    const lineSubtotal = BigInt(item.unitPriceCents) * BigInt(item.quantity);
    const safeLineSubtotal = toSafeNumber(
      lineSubtotal,
      `items[${item.index}].lineSubtotalCents`,
      issues,
    );
    if (safeLineSubtotal !== null) {
      subtotalCents += lineSubtotal;
      lineAmounts.push({
        ...item,
        subtotalCents: lineSubtotal,
        remainingCents: lineSubtotal,
        discountCents: 0n,
      });
    }
  }
  toSafeNumber(subtotalCents, "subtotalCents", issues);

  if (issues.length > 0) {
    throw new OrderValidationError(issues);
  }

  return { lineAmounts, promotions, appliedCodes, subtotalCents };
}

function allocateFixedDiscount(lines, eligibleIndices, discountCents, eligibleSubtotal) {
  const allocations = new Map();
  let allocated = 0n;
  const remainders = [];

  for (const index of eligibleIndices) {
    const numerator = lines[index].remainingCents * discountCents;
    const amount = numerator / eligibleSubtotal;
    allocations.set(index, amount);
    allocated += amount;
    remainders.push({ index, remainder: numerator % eligibleSubtotal });
  }

  let centsToDistribute = discountCents - allocated;
  remainders.sort((left, right) => {
    if (left.remainder > right.remainder) return -1;
    if (left.remainder < right.remainder) return 1;
    return left.index - right.index;
  });

  for (const entry of remainders) {
    if (centsToDistribute === 0n) break;
    allocations.set(entry.index, allocations.get(entry.index) + 1n);
    centsToDistribute -= 1n;
  }

  return allocations;
}

export function calculateOrder(input) {
  const { lineAmounts, promotions, appliedCodes, subtotalCents } = validateOrder(input);
  const promotionResults = [];

  for (const code of appliedCodes) {
    const promotion = promotions.get(code);
    const eligibleIndices = [];
    let eligibleSubtotal = 0n;

    lineAmounts.forEach((line, index) => {
      if (!promotion.eligibleSkus || promotion.eligibleSkus.has(line.sku)) {
        eligibleIndices.push(index);
        eligibleSubtotal += line.remainingCents;
      }
    });

    let discountCents = 0n;
    if (promotion.type === "percentage") {
      const percentage = BigInt(promotion.value);
      for (const index of eligibleIndices) {
        const line = lineAmounts[index];
        const amount = (line.remainingCents * percentage + 50n) / 100n;
        line.remainingCents -= amount;
        line.discountCents += amount;
        discountCents += amount;
      }
    } else {
      discountCents =
        BigInt(promotion.value) < eligibleSubtotal
          ? BigInt(promotion.value)
          : eligibleSubtotal;
      if (discountCents > 0n) {
        const allocations = allocateFixedDiscount(
          lineAmounts,
          eligibleIndices,
          discountCents,
          eligibleSubtotal,
        );
        for (const [index, amount] of allocations) {
          lineAmounts[index].remainingCents -= amount;
          lineAmounts[index].discountCents += amount;
        }
      }
    }

    promotionResults.push({
      code,
      discountCents: Number(discountCents),
    });
  }

  const totalDiscountCents = lineAmounts.reduce(
    (total, line) => total + line.discountCents,
    0n,
  );
  const totalCents = lineAmounts.reduce(
    (total, line) => total + line.remainingCents,
    0n,
  );

  return {
    subtotalCents: Number(subtotalCents),
    discountCents: Number(totalDiscountCents),
    totalCents: Number(totalCents),
    appliedPromotions: promotionResults,
    items: lineAmounts.map((line) => ({
      sku: line.sku,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      subtotalCents: Number(line.subtotalCents),
      discountCents: Number(line.discountCents),
      totalCents: Number(line.remainingCents),
    })),
  };
}
