import express, { Router } from "express";
import type { Filter } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { env } from "../../config/env.js";
import { assertOwner, currentUser, verifyAdmin, verifyToken } from "../../middleware/auth.js";
import type { Order, PaymentStatus } from "../../types.js";
import { ApiError, handle, notFound, parse } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString, containsRegex } from "../../utils/text.js";
import { buyerView } from "../orders/order.service.js";
import { abandonOrder, settleOrder } from "./payment.service.js";
import { stripe } from "./stripe.js";

export const paymentRoutes = Router();

/** Called by the success page. The session is read from Stripe before anything is marked paid. */
paymentRoutes.post(
  "/verify",
  verifyToken,
  handle(async (req) => {
    const { sessionId } = parse(
      z.object({ sessionId: z.string().regex(/^cs_\w+$/, "This payment link is not valid") }),
      req.body,
    );
    const { orders } = await collections();
    const order = await orders.findOne({ "payment.sessionId": sessionId });
    if (!order) throw notFound("Order");
    assertOwner(order.buyerId, currentUser(req), "order");
    if (order.status === "completed") return buyerView(order);
    const session = await stripe().checkout.sessions.retrieve(sessionId);
    return buyerView((await settleOrder(session, "redirect")) ?? order);
  }),
);

paymentRoutes.post(
  "/cancel",
  verifyToken,
  handle(async (req) => {
    const { orderNo } = parse(z.object({ orderNo: z.string().min(4).max(20) }), req.body);
    const { orders } = await collections();
    const order = await orders.findOne({ orderNo });
    if (!order) throw notFound("Order");
    assertOwner(order.buyerId, currentUser(req), "order");
    return buyerView((await abandonOrder(order)) ?? order);
  }),
);

/** Stripe calls this directly, so an order is completed even if the buyer closes the tab. */
export const webhookRoute = Router();
webhookRoute.post(
  "/",
  express.raw({ type: "application/json" }),
  handle(async (req) => {
    if (!env.stripeWebhookSecret) throw new ApiError(503, "The webhook is not configured");
    let event;
    try {
      event = stripe().webhooks.constructEvent(
        req.body as Buffer,
        req.headers["stripe-signature"] ?? "",
        env.stripeWebhookSecret,
      );
    } catch {
      throw new ApiError(400, "The webhook signature is not valid");
    }
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired":
        await settleOrder(
          event.data.object,
          "webhook",
          event.type === "checkout.session.async_payment_failed",
        );
    }
    return { received: true };
  }),
);

export const adminPaymentRoutes = Router();
adminPaymentRoutes.use(verifyAdmin);

adminPaymentRoutes.get(
  "/",
  handle(async (req) => {
    const { orders } = await collections();
    const filter: Filter<Order> = {};
    const status = asString(req.query.status);
    if (["unpaid", "paid", "failed", "cancelled"].includes(status)) {
      filter["payment.status"] = status as PaymentStatus;
    }
    const search = asString(req.query.search);
    if (search) filter["payment.transactionId"] = containsRegex(search);
    return paginate(orders, [{ $match: filter }], readPage(req.query), { createdAt: -1 }, [
      {
        $project: {
          orderNo: 1,
          buyerName: 1,
          buyerEmail: 1,
          createdAt: 1,
          "payment.gateway": 1,
          "payment.status": 1,
          "payment.transactionId": 1,
          "payment.amount": 1,
          "payment.currency": 1,
          "payment.validatedAt": 1,
          "payment.validation": 1,
        },
      },
    ]);
  }),
);
