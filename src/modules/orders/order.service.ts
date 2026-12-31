import { ObjectId } from "mongodb";
import { collections } from "../../config/db.js";
import type { Order, OrderItem, Product, User } from "../../types.js";
import { badRequest, conflict } from "../../utils/http.js";
import { orderNumber, round2 } from "../../utils/text.js";
import { PUBLIC } from "../products/product.service.js";

export const COMMISSION_RATE = 0.1;

export function priceItems(products: Product[]) {
  const items: OrderItem[] = products.map((product) => {
    const price = product.effectivePrice;
    const commission = round2(price * COMMISSION_RATE);
    return {
      productId: product._id,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      name: product.name,
      slug: product.slug,
      thumbnail: product.thumbnail,
      quantity: 1,
      regularPrice: product.price,
      price,
      commission,
      net: round2(price - commission),
      downloadCount: 0,
      lastDownloadedAt: null,
    };
  });
  const subtotal = round2(items.reduce((sum, item) => sum + item.regularPrice, 0));
  const total = round2(items.reduce((sum, item) => sum + item.price, 0));
  return { items, subtotal, total, discount: round2(subtotal - total) };
}

/** Prices always come from the database. The browser only says which products it wants. */
export async function quote(productIds: ObjectId[], buyer: User) {
  const { products, orders } = await collections();
  const [found, owned] = await Promise.all([
    products.find({ ...PUBLIC, _id: { $in: productIds } }).toArray(),
    orders
      .find({ buyerId: buyer._id, status: "completed", "items.productId": { $in: productIds } })
      .project<Pick<Order, "items">>({ "items.productId": 1 })
      .toArray(),
  ]);
  const ownedIds = new Set(owned.flatMap((order) => order.items.map((item) => String(item.productId))));
  const available = productIds.flatMap((id) =>
    found.filter((product) => product._id.equals(id) && !ownedIds.has(String(id))),
  );
  return {
    ...priceItems(available),
    alreadyOwned: found.filter((product) => ownedIds.has(String(product._id))).map((p) => p.name),
    unavailable: productIds.length - found.length,
  };
}

export async function createOrder(productIds: ObjectId[], buyer: User): Promise<Order> {
  const { items, subtotal, discount, total, alreadyOwned, unavailable } = await quote(
    productIds,
    buyer,
  );
  if (alreadyOwned.length) throw conflict(`You already own ${alreadyOwned.join(", ")}`);
  if (unavailable) throw conflict("A product in your order is no longer available");
  if (!items.length) throw badRequest("Choose at least one product");
  const now = new Date();
  const order: Order = {
    _id: new ObjectId(),
    orderNo: orderNumber(),
    buyerId: buyer._id,
    buyerName: buyer.name,
    buyerEmail: buyer.email,
    items,
    subtotal,
    discount,
    total,
    status: "pending",
    payment: {
      gateway: "stripe",
      status: "unpaid",
      sessionId: null,
      transactionId: null,
      amount: total,
      currency: "usd",
      validatedAt: null,
      validation: null,
    },
    createdAt: now,
    updatedAt: now,
    paidAt: null,
  };
  await (await collections()).orders.insertOne(order);
  return order;
}

/** Seller ids stay out, and so does the Stripe session id. */
export function buyerView(order: Order) {
  const { sessionId: _sessionId, ...payment } = order.payment;
  return { ...order, payment };
}
