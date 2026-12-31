import { Router } from "express";
import type { Filter } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import {
  assertOwner,
  currentUser,
  verifyAdmin,
  verifyBuyer,
  verifyToken,
} from "../../middleware/auth.js";
import type { Order, OrderStatus } from "../../types.js";
import { forbidden, handle, notFound, parse, toObjectId } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString, containsRegex } from "../../utils/text.js";
import { startCheckout } from "../payments/payment.service.js";
import { createDownloadUrl } from "../uploads/storage.js";
import { buyerView, createOrder, quote } from "./order.service.js";

const idsSchema = z.object({
  productIds: z
    .array(z.string())
    .min(1, "Choose at least one product")
    .max(20, "Buy up to 20 products at a time")
    .transform((ids) => [...new Set(ids)]),
});

const readIds = (body: unknown) =>
  parse(idsSchema, body).productIds.map((id) => toObjectId(id, "Product"));

export const orderRoutes = Router();

orderRoutes.post(
  "/quote",
  verifyBuyer,
  handle(async (req) => quote(readIds(req.body), currentUser(req))),
);

orderRoutes.post(
  "/checkout",
  verifyBuyer,
  handle(async (req) => {
    const order = await createOrder(readIds(req.body), currentUser(req));
    return { orderNo: order.orderNo, checkoutUrl: await startCheckout(order) };
  }, 201),
);

/** Any signed-in account may read its own orders: a Buyer who became a Seller keeps them. */
orderRoutes.get(
  "/",
  verifyToken,
  handle(async (req) => {
    const { orders } = await collections();
    const page = await paginate<Order>(
      orders,
      [{ $match: { buyerId: currentUser(req)._id } }],
      readPage(req.query),
      { createdAt: -1 },
    );
    return { ...page, items: page.items.map(buyerView) };
  }),
);

/** Everything the account can download, with a flag when the seller published an update. */
orderRoutes.get(
  "/downloads",
  verifyToken,
  handle(async (req) => {
    const { orders } = await collections();
    return orders
      .aggregate([
        { $match: { buyerId: currentUser(req)._id, status: "completed" } },
        { $sort: { paidAt: -1 } },
        { $unwind: "$items" },
        {
          $lookup: {
            from: "products",
            localField: "items.productId",
            foreignField: "_id",
            pipeline: [
              {
                $project: {
                  fileType: 1, fileSize: 1, version: 1, releaseNote: 1, fileUpdatedAt: 1, status: 1,
                },
              },
            ],
            as: "product",
          },
        },
        { $set: { product: { $first: "$product" } } },
        { $match: { product: { $ne: null } } },
        {
          $project: {
            _id: 0,
            orderNo: 1,
            paidAt: 1,
            productId: "$items.productId",
            name: "$items.name",
            slug: "$items.slug",
            thumbnail: "$items.thumbnail",
            sellerName: "$items.sellerName",
            downloadCount: "$items.downloadCount",
            lastDownloadedAt: "$items.lastDownloadedAt",
            fileType: "$product.fileType",
            fileSize: "$product.fileSize",
            version: "$product.version",
            releaseNote: "$product.releaseNote",
            isPublic: { $eq: ["$product.status", "approved"] },
            hasUpdate: {
              $gt: ["$product.fileUpdatedAt", { $ifNull: ["$items.lastDownloadedAt", "$paidAt"] }],
            },
          },
        },
      ])
      .toArray();
  }),
);

orderRoutes.post(
  "/downloads/:productId",
  verifyToken,
  handle(async (req) => {
    const productId = toObjectId(req.params.productId, "Product");
    const { orders, products } = await collections();
    const owns = { buyerId: currentUser(req)._id, status: "completed" as const, "items.productId": productId };
    const [order, product] = await Promise.all([
      orders.findOne(owns, { projection: { _id: 1 } }),
      products.findOne({ _id: productId }),
    ]);
    if (!order) throw forbidden("Buy this product to download it");
    if (!product) throw notFound("Product file");
    const url = await createDownloadUrl(product.file.key, req);
    await orders.updateOne(
      { _id: order._id },
      {
        $inc: { "items.$[item].downloadCount": 1 },
        $set: { "items.$[item].lastDownloadedAt": new Date() },
      },
      { arrayFilters: [{ "item.productId": productId }] },
    );
    return { url, name: product.file.name };
  }),
);

/** Lets the product page show "Download" or "Write a review" instead of "Buy". */
orderRoutes.get(
  "/owns/:productId",
  verifyToken,
  handle(async (req) => {
    const productId = toObjectId(req.params.productId, "Product");
    const buyerId = currentUser(req)._id;
    const { orders, reviews } = await collections();
    const [order, review] = await Promise.all([
      orders.findOne({ buyerId, status: "completed", "items.productId": productId }),
      reviews.findOne({ buyerId, productId }),
    ]);
    return { owned: Boolean(order), review };
  }),
);

orderRoutes.get(
  "/:orderNo",
  verifyToken,
  handle(async (req) => {
    const { orders } = await collections();
    const order = await orders.findOne({ orderNo: asString(req.params.orderNo) });
    if (!order) throw notFound("Order");
    assertOwner(order.buyerId, currentUser(req), "order");
    return buyerView(order);
  }),
);

/** Read only on purpose: there is no route that lets an Admin mark an order as paid. */
export const adminOrderRoutes = Router();
adminOrderRoutes.use(verifyAdmin);

adminOrderRoutes.get(
  "/",
  handle(async (req) => {
    const { orders } = await collections();
    const filter: Filter<Order> = {};
    const status = asString(req.query.status);
    if (["pending", "completed", "failed", "cancelled"].includes(status)) {
      filter.status = status as OrderStatus;
    }
    const search = asString(req.query.search);
    if (search) {
      filter.$or = [{ orderNo: containsRegex(search) }, { buyerEmail: containsRegex(search) }];
    }
    const page = await paginate<Order>(
      orders,
      [{ $match: filter }],
      readPage(req.query),
      { createdAt: -1 },
    );
    return { ...page, items: page.items.map(buyerView) };
  }),
);
