import { Router } from "express";
import { type Filter, ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import {
  assertOwner,
  currentUser,
  verifyAdmin,
  verifyBuyer,
  verifySeller,
} from "../../middleware/auth.js";
import type { Review } from "../../types.js";
import { conflict, forbidden, handle, notFound, parse, toObjectId } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString, containsRegex } from "../../utils/text.js";
import { findProduct } from "../products/product.service.js";
import { refreshRating, reviewStages } from "./review.service.js";

const reviewSchema = z.object({
  rating: z.number().int().min(1, "Choose a rating").max(5),
  comment: z.string().trim().min(10, "Write at least 10 characters").max(800),
});

export const reviewRoutes = Router();

/** Home page: the newest good reviews, one per buyer and product, straight from real orders. */
reviewRoutes.get(
  "/highlights",
  handle(async () => {
    const { reviews } = await collections();
    return reviews
      .aggregate([
        { $match: { status: "visible", rating: { $gte: 4 } } },
        { $sort: { createdAt: -1 } },
        ...reviewStages,
        { $match: { "product.status": "approved" } },
        { $limit: 6 },
      ])
      .toArray();
  }),
);

reviewRoutes.get(
  "/product/:productId",
  handle(async (req) => {
    const { reviews } = await collections();
    const productId = toObjectId(req.params.productId, "Product");
    const match = { productId, status: "visible" as const };
    const [page, spread] = await Promise.all([
      paginate(reviews, [{ $match: match }], readPage(req.query, 5), { createdAt: -1 }, reviewStages),
      reviews
        .aggregate([{ $match: match }, { $group: { _id: "$rating", count: { $sum: 1 } } }])
        .toArray(),
    ]);
    return {
      ...page,
      spread: [5, 4, 3, 2, 1].map((rating) => ({
        rating,
        count: spread.find((row) => row._id === rating)?.count ?? 0,
      })),
    };
  }),
);

/** The buyer's reviews plus the purchased products that still wait for one. */
reviewRoutes.get(
  "/mine",
  verifyBuyer,
  handle(async (req) => {
    const { reviews, orders } = await collections();
    const buyerId = currentUser(req)._id;
    const [mine, purchased] = await Promise.all([
      reviews
        .aggregate([{ $match: { buyerId } }, { $sort: { updatedAt: -1 } }, ...reviewStages])
        .toArray(),
      orders
        .aggregate([
          { $match: { buyerId, status: "completed" } },
          { $unwind: "$items" },
          {
            $group: {
              _id: "$items.productId",
              name: { $first: "$items.name" },
              slug: { $first: "$items.slug" },
              thumbnail: { $first: "$items.thumbnail" },
              sellerId: { $first: "$items.sellerId" },
              paidAt: { $max: "$paidAt" },
            },
          },
          {
            $lookup: {
              from: "products",
              localField: "_id",
              foreignField: "_id",
              pipeline: [{ $project: { status: 1 } }],
              as: "product",
            },
          },
          { $match: { "product.status": { $nin: ["deleted"] }, product: { $ne: [] } } },
          { $sort: { paidAt: -1 } },
          { $project: { product: 0 } },
        ])
        .toArray(),
    ]);
    const reviewed = new Set(mine.map((review) => String(review.productId)));
    return {
      reviews: mine,
      waiting: purchased.filter(
        (item) => !reviewed.has(String(item._id)) && !buyerId.equals(item.sellerId),
      ),
    };
  }),
);

reviewRoutes.post(
  "/",
  verifyBuyer,
  handle(async (req) => {
    const { productId: rawId, ...input } = parse(
      reviewSchema.extend({ productId: z.string() }),
      req.body,
    );
    const user = currentUser(req);
    const product = await findProduct(toObjectId(rawId, "Product"));
    if (product.sellerId.equals(user._id)) throw forbidden("You cannot review your own product");
    const { orders, reviews } = await collections();
    const order = await orders.findOne({
      buyerId: user._id,
      status: "completed",
      "items.productId": product._id,
    });
    if (!order) throw forbidden("Only buyers who purchased this product can review it");
    if (await reviews.findOne({ buyerId: user._id, productId: product._id })) {
      throw conflict("You already reviewed this product. You can edit that review");
    }
    const now = new Date();
    const review: Review = {
      _id: new ObjectId(),
      productId: product._id,
      sellerId: product.sellerId,
      buyerId: user._id,
      orderId: order._id,
      ...input,
      status: "visible",
      moderationReason: null,
      createdAt: now,
      updatedAt: now,
    };
    await reviews.insertOne(review); // a unique index also stops two requests at once
    await refreshRating(product._id);
    return review;
  }, 201),
);

async function ownReview(req: Parameters<typeof currentUser>[0]) {
  const { reviews } = await collections();
  const review = await reviews.findOne({ _id: toObjectId(req.params.id, "Review") });
  if (!review) throw notFound("Review");
  assertOwner(review.buyerId, currentUser(req), "review");
  if (review.status === "removed") {
    throw forbidden("This review was removed by a moderator and can no longer be changed");
  }
  return review;
}

reviewRoutes.patch(
  "/:id",
  verifyBuyer,
  handle(async (req) => {
    const input = parse(reviewSchema, req.body);
    const review = await ownReview(req);
    const { reviews } = await collections();
    await reviews.updateOne({ _id: review._id }, { $set: { ...input, updatedAt: new Date() } });
    await refreshRating(review.productId);
    return { ...review, ...input };
  }),
);

reviewRoutes.delete(
  "/:id",
  verifyBuyer,
  handle(async (req) => {
    const review = await ownReview(req);
    const { reviews } = await collections();
    await reviews.deleteOne({ _id: review._id });
    await refreshRating(review.productId);
  }),
);

const ratingFilter = (value: unknown) => {
  const rating = Number(asString(value));
  return rating >= 1 && rating <= 5 ? { rating } : {};
};

/** Read only: a seller can look at reviews but has no route to change them. */
export const sellerReviewRoutes = Router();
sellerReviewRoutes.use(verifySeller);

sellerReviewRoutes.get(
  "/",
  handle(async (req) => {
    const { reviews, products } = await collections();
    const sellerId = currentUser(req)._id;
    const productId = asString(req.query.productId);
    const filter: Filter<Review> = {
      sellerId,
      status: "visible",
      ...ratingFilter(req.query.rating),
      ...(productId ? { productId: toObjectId(productId, "Product") } : {}),
    };
    const [page, options] = await Promise.all([
      paginate(reviews, [{ $match: filter }], readPage(req.query), { createdAt: -1 }, reviewStages),
      products
        .find({ sellerId, status: { $ne: "deleted" } }, { projection: { name: 1 } })
        .sort({ name: 1 })
        .toArray(),
    ]);
    return { ...page, products: options };
  }),
);

export const adminReviewRoutes = Router();
adminReviewRoutes.use(verifyAdmin);

adminReviewRoutes.get(
  "/",
  handle(async (req) => {
    const { reviews } = await collections();
    const filter: Filter<Review> = ratingFilter(req.query.rating);
    const status = asString(req.query.status);
    if (status === "visible" || status === "removed") filter.status = status;
    const search = asString(req.query.search);
    if (search) filter.comment = containsRegex(search);
    return paginate(reviews, [{ $match: filter }], readPage(req.query), { createdAt: -1 }, reviewStages);
  }),
);

adminReviewRoutes.patch(
  "/:id/remove",
  handle(async (req) => {
    const { reason } = parse(
      z.object({ reason: z.string().trim().min(5, "Write a moderation reason").max(400) }),
      req.body,
    );
    const { reviews } = await collections();
    const review = await reviews.findOneAndUpdate(
      { _id: toObjectId(req.params.id, "Review"), status: "visible" },
      { $set: { status: "removed", moderationReason: reason, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!review) throw notFound("Visible review");
    await refreshRating(review.productId);
    return review;
  }),
);
