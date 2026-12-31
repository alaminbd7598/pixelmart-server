import type Stripe from "stripe";
import { ObjectId } from "mongodb";
import { collections } from "../../config/db.js";
import { env } from "../../config/env.js";
import type { Order, Payment } from "../../types.js";
import { stripe, toCents } from "./stripe.js";

export async function startCheckout(order: Order) {
  const { orders } = await collections();
  try {
    const session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        customer_email: order.buyerEmail,
        client_reference_id: order.orderNo,
        metadata: { orderId: order._id.toHexString() },
        payment_intent_data: { metadata: { orderNo: order.orderNo } },
        line_items: order.items.map((item) => ({
          quantity: 1,
          price_data: {
            currency: order.payment.currency,
            unit_amount: toCents(item.price),
            product_data: { name: item.name },
          },
        })),
        success_url: `${env.clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${env.clientUrl}/payment/cancelled?order=${order.orderNo}`,
      },
      { idempotencyKey: `checkout-${order.orderNo}` },
    );
    await orders.updateOne({ _id: order._id }, { $set: { "payment.sessionId": session.id } });
    return session.url!;
  } catch (error) {
    await orders.deleteOne({ _id: order._id, "payment.sessionId": null });
    throw error;
  }
}

const validationOf = (
  session: Stripe.Checkout.Session,
  order: Order,
  source: "redirect" | "webhook",
): NonNullable<Payment["validation"]> => ({
  source,
  sessionStatus: session.status,
  paymentStatus: session.payment_status,
  amountMatched:
    session.amount_total === toCents(order.total) && session.currency === order.payment.currency,
  livemode: session.livemode,
});

/**
 * The only place where an order can become paid. It works from a session that was read
 * from Stripe with the secret key (or from a signed webhook), never from browser data.
 */
export async function settleOrder(
  session: Stripe.Checkout.Session,
  source: "redirect" | "webhook",
  paymentFailed = false,
): Promise<Order | null> {
  const orderId = session.metadata?.orderId ?? "";
  if (!ObjectId.isValid(orderId)) return null;
  const { orders, products, users } = await collections();
  const order = await orders.findOne({
    _id: new ObjectId(orderId),
    "payment.sessionId": session.id,
  });
  if (!order || order.status === "completed") return order;

  const validation = validationOf(session, order, source);
  const now = new Date();
  const intent = session.payment_intent;
  const transactionId = typeof intent === "string" ? intent : (intent?.id ?? null);

  if (session.payment_status === "paid" && validation.amountMatched) {
    // The status in the filter means that a webhook and a redirect arriving together
    // can count the sale only once.
    const updated = await orders.findOneAndUpdate(
      { _id: order._id, status: { $ne: "completed" } },
      {
        $set: {
          status: "completed",
          "payment.status": "paid",
          "payment.transactionId": transactionId,
          "payment.validatedAt": now,
          "payment.validation": validation,
          paidAt: now,
          updatedAt: now,
        },
      },
      { returnDocument: "after" },
    );
    if (updated) {
      const productIds = updated.items.map((item) => item.productId);
      await Promise.all([
        products.updateMany({ _id: { $in: productIds } }, { $inc: { totalSales: 1 } }),
        users.updateOne({ _id: updated.buyerId }, { $pullAll: { cart: productIds } }),
      ]);
      return updated;
    }
    return orders.findOne({ _id: order._id });
  }

  // A paid session that reaches this line was paid with the wrong amount or currency.
  const failed = paymentFailed || session.payment_status === "paid";
  const expired = session.status === "expired";
  if (!failed && !expired) return order; // still open, or the bank is still processing it
  return closeOrder(order, failed ? "failed" : "cancelled", { validation, transactionId });
}

export async function closeOrder(
  order: Order,
  status: "failed" | "cancelled",
  details: Partial<Pick<Payment, "validation" | "transactionId">> = {},
) {
  const { orders } = await collections();
  const now = new Date();
  await orders.updateOne(
    { _id: order._id, status: "pending" },
    {
      $set: {
        status,
        "payment.status": status,
        "payment.validatedAt": now,
        "payment.validation": details.validation ?? null,
        "payment.transactionId": details.transactionId ?? null,
        updatedAt: now,
      },
    },
  );
  return orders.findOne({ _id: order._id });
}

/** The buyer came back without paying. Stripe decides whether that was a decline or a cancel. */
export async function abandonOrder(order: Order) {
  if (order.status !== "pending" || !order.payment.sessionId) return order;
  const session = await stripe().checkout.sessions.retrieve(order.payment.sessionId, {
    expand: ["payment_intent"],
  });
  if (session.payment_status === "paid") return settleOrder(session, "redirect");
  if (session.status === "open") {
    await stripe().checkout.sessions.expire(session.id);
  }
  const intent = session.payment_intent;
  const declined = typeof intent === "object" && Boolean(intent?.last_payment_error);
  return closeOrder(order, declined ? "failed" : "cancelled", {
    validation: validationOf(session, order, "redirect"),
    transactionId: typeof intent === "object" ? (intent?.id ?? null) : intent,
  });
}
