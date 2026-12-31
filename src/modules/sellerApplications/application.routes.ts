import { Router } from "express";
import { type Filter, ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { currentUser, verifyAdmin, verifyBuyer, verifyToken } from "../../middleware/auth.js";
import type { SellerApplication } from "../../types.js";
import { conflict, handle, notFound, parse, toObjectId } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString, containsRegex } from "../../utils/text.js";
import { syncSellerProducts } from "../users/user.service.js";

const applicationSchema = z.object({
  storeName: z.string().trim().min(3, "Store name needs at least 3 characters").max(50),
  storeDescription: z
    .string()
    .trim()
    .min(40, "Describe your store in at least 40 characters")
    .max(800),
  phone: z.string().trim().regex(/^[+\d][\d\s()-]{5,19}$/, "Enter a valid phone number"),
  portfolioUrl: z.union([
    z.literal(""),
    z.url({ protocol: /^https?$/, message: "Enter a full link, like https://example.com" }),
  ]),
  productTypes: z.array(z.string().trim().min(2).max(40)).min(1, "Choose what you will sell").max(10),
});

export const applicationRoutes = Router();

applicationRoutes.get(
  "/me",
  verifyToken,
  handle(async (req) => {
    const { sellerApplications } = await collections();
    return sellerApplications.findOne({ userId: currentUser(req)._id });
  }),
);

/** One application per person. A rejected one can be corrected and sent again. */
applicationRoutes.post(
  "/",
  verifyBuyer,
  handle(async (req) => {
    const input = parse(applicationSchema, req.body);
    const userId = currentUser(req)._id;
    const { sellerApplications } = await collections();
    const existing = await sellerApplications.findOne({ userId });
    if (existing?.status === "pending") throw conflict("Your application is already being reviewed");
    const now = new Date();
    const application: SellerApplication = {
      _id: existing?._id ?? new ObjectId(),
      userId,
      ...input,
      status: "pending",
      reviewNote: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await sellerApplications.replaceOne({ _id: application._id }, application, { upsert: true });
    return application;
  }, 201),
);

export const adminApplicationRoutes = Router();
adminApplicationRoutes.use(verifyAdmin);

adminApplicationRoutes.get(
  "/",
  handle(async (req) => {
    const { sellerApplications } = await collections();
    const filter: Filter<SellerApplication> = {};
    const status = asString(req.query.status);
    if (status === "pending" || status === "approved" || status === "rejected") filter.status = status;
    const search = asString(req.query.search);
    if (search) filter.storeName = containsRegex(search);
    return paginate(
      sellerApplications,
      [{ $match: filter }],
      readPage(req.query),
      { createdAt: -1 },
      [
        {
          $lookup: {
            from: "users",
            localField: "userId",
            foreignField: "_id",
            pipeline: [{ $project: { name: 1, email: 1, image: 1, role: 1, status: 1 } }],
            as: "user",
          },
        },
        { $set: { user: { $first: "$user" } } },
      ],
    );
  }),
);

const decisionSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({
    status: z.literal("rejected"),
    note: z.string().trim().min(5, "Write a short reason for the applicant").max(400),
  }),
]);

adminApplicationRoutes.patch(
  "/:id",
  handle(async (req) => {
    const decision = parse(decisionSchema, req.body);
    const { sellerApplications, users } = await collections();
    const now = new Date();
    // The status in the filter makes sure two Admins cannot decide the same application twice.
    const application = await sellerApplications.findOneAndUpdate(
      { _id: toObjectId(req.params.id, "Application"), status: "pending" },
      {
        $set: {
          status: decision.status,
          reviewNote: decision.status === "rejected" ? decision.note : null,
          reviewedBy: currentUser(req)._id,
          reviewedAt: now,
          updatedAt: now,
        },
      },
      { returnDocument: "after" },
    );
    if (!application) throw notFound("Pending application");
    if (decision.status === "approved") {
      await users.updateOne(
        { _id: application.userId, role: "buyer" },
        {
          $set: {
            role: "seller",
            storeName: application.storeName,
            storeDescription: application.storeDescription,
            phone: application.phone,
            website: application.portfolioUrl,
            updatedAt: now,
          },
        },
      );
      await syncSellerProducts(application.userId);
    }
    return application;
  }),
);
