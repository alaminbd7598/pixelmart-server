import { collections } from "../config/db.js";

/** Creating an index that already exists does nothing, so this is safe to run again. */
export async function createIndexes() {
  const { users, categories, products, sellerApplications, orders, reviews } = await collections();

  await users.createIndexes([
    { key: { email: 1 }, unique: true },
    { key: { role: 1, status: 1, createdAt: -1 } }, // user table, featured creators, last-admin check
    { key: { createdAt: -1 } }, // registration chart
  ]);
  await categories.createIndexes([{ key: { slug: 1 }, unique: true }]);
  await products.createIndexes([
    { key: { slug: 1 }, unique: true },
    { key: { "file.key": 1 }, unique: true }, // one stored file belongs to one product
    // Explore: every public query starts with these two fields, then one sort order.
    { key: { status: 1, sellerActive: 1, approvedAt: -1 } },
    { key: { status: 1, sellerActive: 1, effectivePrice: 1 } },
    { key: { status: 1, sellerActive: 1, totalSales: -1, ratingAvg: -1 } },
    { key: { status: 1, sellerActive: 1, ratingAvg: -1, ratingCount: -1 } },
    { key: { categoryId: 1, status: 1 } }, // category filter and distribution
    { key: { sellerId: 1, createdAt: -1 } }, // My Products
  ]);
  await sellerApplications.createIndexes([
    { key: { userId: 1 }, unique: true },
    { key: { status: 1, createdAt: -1 } },
  ]);
  await orders.createIndexes([
    { key: { orderNo: 1 }, unique: true },
    { key: { "payment.sessionId": 1 }, unique: true, partialFilterExpression: { "payment.sessionId": { $type: "string" } } },
    { key: { "payment.transactionId": 1 }, sparse: true },
    { key: { buyerId: 1, createdAt: -1 } }, // My Purchases
    { key: { buyerId: 1, status: 1, "items.productId": 1 } }, // "does this buyer own it?"
    { key: { "items.sellerId": 1, status: 1, paidAt: -1 } }, // seller sales and earnings
    { key: { status: 1, paidAt: -1 } }, // admin revenue chart
  ]);
  await reviews.createIndexes([
    { key: { productId: 1, buyerId: 1 }, unique: true }, // one review per purchased product
    { key: { productId: 1, status: 1, createdAt: -1 } },
    { key: { sellerId: 1, status: 1, createdAt: -1 } },
    { key: { buyerId: 1, updatedAt: -1 } },
  ]);
}
