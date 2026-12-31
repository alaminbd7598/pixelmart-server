import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { verifyAdmin } from "../../middleware/auth.js";
import { conflict, handle, notFound, parse, toObjectId } from "../../utils/http.js";
import { slugify } from "../../utils/text.js";

const categorySchema = z.object({
  name: z.string().trim().min(2, "Category name is too short").max(40),
  description: z.string().trim().max(160).default(""),
});

export const categoryRoutes = Router();

categoryRoutes.get(
  "/",
  handle(async () => {
    const { categories } = await collections();
    return categories
      .aggregate([
        { $match: { active: true } },
        {
          $lookup: {
            from: "products",
            localField: "_id",
            foreignField: "categoryId",
            pipeline: [
              { $match: { status: "approved", sellerActive: true } },
              { $count: "total" },
            ],
            as: "count",
          },
        },
        { $set: { productCount: { $ifNull: [{ $first: "$count.total" }, 0] } } },
        { $project: { count: 0 } },
        { $sort: { name: 1 } },
      ])
      .toArray();
  }),
);

export const adminCategoryRoutes = Router();
adminCategoryRoutes.use(verifyAdmin);

adminCategoryRoutes.get(
  "/",
  handle(async () => {
    const { categories } = await collections();
    return categories.find().sort({ name: 1 }).toArray();
  }),
);

adminCategoryRoutes.post(
  "/",
  handle(async (req) => {
    const input = parse(categorySchema, req.body);
    const { categories } = await collections();
    const slug = slugify(input.name);
    if (await categories.findOne({ slug })) throw conflict("This category already exists");
    const category = { _id: new ObjectId(), ...input, slug, active: true, createdAt: new Date() };
    await categories.insertOne(category);
    return category;
  }, 201),
);

adminCategoryRoutes.patch(
  "/:id",
  handle(async (req) => {
    const { active } = parse(z.object({ active: z.boolean() }), req.body);
    const { categories } = await collections();
    const updated = await categories.findOneAndUpdate(
      { _id: toObjectId(req.params.id, "Category") },
      { $set: { active } },
      { returnDocument: "after" },
    );
    if (!updated) throw notFound("Category");
    return updated;
  }),
);
