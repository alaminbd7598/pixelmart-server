import "dotenv/config";

const trimSlash = (value: string) => value.trim().replace(/\/+$/, "");

/** Pasted values often carry a stray space, line break or quotes. */
const secret = (value = "") => value.trim().replace(/^["']|["']$/g, "");

export const env = {
  port: Number(process.env.PORT ?? 5000),
  isProduction: process.env.NODE_ENV === "production",
  mongoUri: secret(process.env.MONGODB_URI),
  dbName: process.env.DB_NAME || "pixelmart",
  clientUrl: trimSlash(process.env.CLIENT_URL ?? "http://localhost:3000"),
  stripeSecretKey: secret(process.env.STRIPE_SECRET_KEY),
  stripeWebhookSecret: secret(process.env.STRIPE_WEBHOOK_SECRET),
  /** Only used to point the SDK at a local Stripe stand-in during tests. */
  stripeApiHost: process.env.STRIPE_API_HOST ?? "",
  geminiApiKey: secret(process.env.GEMINI_API_KEY),
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
  geminiFallbackModels: ["gemini-3.1-flash-lite", "gemini-2.5-flash"],
  geminiBaseUrl: trimSlash(
    process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta",
  ),
  imgbbApiKey: secret(process.env.IMGBB_API_KEY),
  hasBlobStore: Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID),
};
