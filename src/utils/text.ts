import { randomBytes } from "node:crypto";

export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** User text goes into a regular expression, so its special characters are escaped. */
export const containsRegex = (value: string) =>
  new RegExp(value.trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

export const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "item";

export const uniqueSlug = (value: string) => `${slugify(value)}-${randomBytes(3).toString("hex")}`;

export const orderNumber = () => `PM-${randomBytes(4).toString("hex").toUpperCase()}`;

export const asString = (value: unknown) => (typeof value === "string" ? value.trim() : "");
