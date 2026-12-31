import { Router } from "express";
import type { Filter } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { assertOwner, currentUser, verifySeller } from "../../middleware/auth.js";
import { PRODUCT_STATUSES, type Product } from "../../types.js";
import { badRequest, handle, parse, toObjectId } from "../../utils/http.js";
import { paginate, readPage } from "../../utils/pagination.js";
import { asString, containsRegex } from "../../utils/text.js";
import { createProductSchema, updateProductSchema } from "./product.schema.js";
import {
  cardStages,
  createProduct,
  deleteProduct,
  detailStages,
  findProduct,
  updateProduct,
} from "./product.service.js";

export const sellerProductRoutes = Router();
sellerProductRoutes.use(verifySeller);

sellerProductRoutes.get(
  "/",
  handle(async (req) => {
    const { products } = await collections();
    const filter: Filter<Product> = {
      sellerId: currentUser(req)._id,
      status: { $ne: "deleted" },
    };
    const status = asString(req.query.status);
    if ((PRODUCT_STATUSES as readonly string[]).includes(status)) {
      filter.status = status as Product["status"];
    }
    const search = asString(req.query.search);
    if (search) filter.name = containsRegex(search);
    return paginate(products, [{ $match: filter }], readPage(req.query), { createdAt: -1 }, cardStages);
  }),
);

sellerProductRoutes.post(
  "/",
  handle(async (req) => createProduct(parse(createProductSchema, req.body), currentUser(req)), 201),
);

async function ownProduct(req: Parameters<typeof currentUser>[0]) {
  const product = await findProduct(toObjectId(req.params.id, "Product"));
  assertOwner(product.sellerId, currentUser(req), "product");
  return product;
}

sellerProductRoutes.get(
  "/:id",
  handle(async (req) => {
    const product = await ownProduct(req);
    const { products } = await collections();
    const [detail] = await products
      .aggregate([{ $match: { _id: product._id } }, ...detailStages])
      .toArray();
    return detail;
  }),
);

sellerProductRoutes.put(
  "/:id",
  handle(async (req) =>
    updateProduct(await ownProduct(req), parse(updateProductSchema, req.body), currentUser(req)),
  ),
);

/** A seller can take a product off sale, and must send it through review to bring it back. */
sellerProductRoutes.patch(
  "/:id/archive",
  handle(async (req) => {
    const { archived } = parse(z.object({ archived: z.boolean() }), req.body);
    const product = await ownProduct(req);
    if (archived === (product.status === "archived")) {
      throw badRequest(archived ? "This product is already archived" : "This product is not archived");
    }
    const { products } = await collections();
    const now = new Date();
    await products.updateOne(
      { _id: product._id },
      {
        $set: archived
          ? { status: "archived", updatedAt: now }
          : { status: "pending", rejectionReason: null, submittedAt: now, updatedAt: now },
      },
    );
    return { status: archived ? "archived" : "pending" };
  }),
);

sellerProductRoutes.delete("/:id", handle(async (req) => deleteProduct(await ownProduct(req))));
