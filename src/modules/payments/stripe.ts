import Stripe from "stripe";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/http.js";

let client: Stripe | undefined;

export function stripe(): Stripe {
  if (!env.stripeSecretKey) {
    throw new ApiError(503, "Payments are not set up on the server yet", "PAYMENT_NOT_CONFIGURED");
  }
  if (!client) {
    const [host, port] = env.stripeApiHost.split(":");
    client = new Stripe(env.stripeSecretKey, {
      timeout: 15_000,
      ...(host ? { host, port: Number(port), protocol: "http" as const } : {}),
    });
  }
  return client;
}

export const toCents = (dollars: number) => Math.round(dollars * 100);
