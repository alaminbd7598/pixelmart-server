import { z } from "zod";

const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((value) => /^https:\/\/\S+$/i.test(value) || /^\/demo\/[\w./-]+$/.test(value), {
    message: "Use an image link that starts with https://",
  });

const money = (label: string) =>
  z.coerce
    .number({ message: `${label} must be a number` })
    .min(1, `${label} must be at least $1`)
    .max(10_000, `${label} is too high`)
    .transform((value) => Math.round(value * 100) / 100);

const fields = {
  name: z.string().trim().min(4, "Product name needs at least 4 characters").max(90),
  categoryId: z.string().regex(/^[a-f\d]{24}$/i, "Choose a category"),
  shortDescription: z
    .string()
    .trim()
    .min(20, "Short description needs at least 20 characters")
    .max(180, "Short description can have up to 180 characters"),
  description: z.string().trim().min(60, "Full description needs at least 60 characters").max(6000),
  thumbnail: imageUrl,
  previews: z.array(imageUrl).min(1, "Add at least one preview image").max(6),
  fileKey: z.string().min(10, "Upload the product file"),
  price: money("Regular price"),
  discountPrice: z.preprocess(
    (value) => (value === "" || value === undefined ? null : value),
    money("Discount price").nullable(),
  ),
  tags: z
    .array(z.string().trim().toLowerCase().min(2).max(24))
    .min(1, "Add at least one tag")
    .max(10, "Use up to 10 tags")
    .transform((tags) => [...new Set(tags)]),
  version: z.string().trim().min(1).max(20).default("1.0"),
  releaseNote: z.string().trim().max(300).default(""),
};

export const createProductSchema = z
  .object(fields)
  .refine((value) => value.discountPrice === null || value.discountPrice < value.price, {
    path: ["discountPrice"],
    message: "Discount price must be lower than the regular price",
  });

export const updateProductSchema = z
  .object({ ...fields, fileKey: fields.fileKey.optional() })
  .refine((value) => value.discountPrice === null || value.discountPrice < value.price, {
    path: ["discountPrice"],
    message: "Discount price must be lower than the regular price",
  });

export const SORTS = {
  recent: { approvedAt: -1 },
  popular: { totalSales: -1, ratingAvg: -1 },
  "price-asc": { effectivePrice: 1 },
  "price-desc": { effectivePrice: -1 },
  rating: { ratingAvg: -1, ratingCount: -1 },
} as const satisfies Record<string, Record<string, 1 | -1>>;
