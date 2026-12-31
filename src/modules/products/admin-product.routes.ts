import { Router } from "express";
import type { Filter } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { verifyAdmin } from "../../middleware/auth.js";
import { PRODUCT_STATUSES, type Product } from "../../types.js";
import { badRequest, handle, notFound, parse, toObjectId } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString, containsRegex } from "../../utils/text.js";
import { createDownloadUrl } from "../uploads/storage.js";
import { cardStages, deleteProduct, detailStages, findProduct } from "./product.service.js";

export const adminProductRoutes = Router();
adminProductRoutes.use(verifyAdmin);

adminProductRoutes.get(
  "/",
  handle(async (req) => {
    const { products } = await collections();
    const filter: Filter<Product> = { status: { $ne: "deleted" } };
    const status = asString(req.query.status);
    if ((PRODUCT_STATUSES as readonly string[]).includes(status)) {
      filter.status = status as Product["status"];
    }
    const search = asString(req.query.search);
    if (search) {
      filter.$or = [{ name: containsRegex(search) }, { sellerName: containsRegex(search) }];
    }
    return paginate(products, [{ $match: filter }], readPage(req.query), { submittedAt: -1 }, cardStages);
  }),
);

adminProductRoutes.get(
  "/:id",
  handle(async (req) => {
    const { products } = await collections();
    const [product] = await products
      .aggregate([
        { $match: { _id: toObjectId(req.params.id, "Product"), status: { $ne: "deleted" } } },
        ...detailStages,
      ])
      .toArray();
    if (!product) throw notFound("Product");
    return product;
  }),
);

/** An Admin checks the real file before approving it. */
adminProductRoutes.get(
  "/:id/file",
  handle(async (req) => {
    const product = await findProduct(toObjectId(req.params.id, "Product"));
    return { url: await createDownloadUrl(product.file.key, req), name: product.file.name };
  }),
);

const statusSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({
    status: z.literal("rejected"),
    reason: z.string().trim().min(5, "Write a reason so the seller knows what to fix").max(500),
  }),
  z.object({ status: z.literal("archived") }),
]);

adminProductRoutes.patch(
  "/:id/status",
  handle(async (req) => {
    const input = parse(statusSchema, req.body);
    const product = await findProduct(toObjectId(req.params.id, "Product"));
    if (product.status === input.status) throw badRequest(`This product is already ${input.status}`);
    const { products } = await collections();
    const now = new Date();
    await products.updateOne(
      { _id: product._id },
      {
        $set: {
          status: input.status,
          rejectionReason: input.status === "rejected" ? input.reason : null,
          updatedAt: now,
          ...(input.status === "approved" ? { approvedAt: product.approvedAt ?? now } : {}),
        },
      },
    );
    return { status: input.status };
  }),
);

adminProductRoutes.delete(
  "/:id",
  handle(async (req) => deleteProduct(await findProduct(toObjectId(req.params.id, "Product")))),
);
