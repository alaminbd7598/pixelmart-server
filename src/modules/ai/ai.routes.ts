import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { handle, parse } from "../../utils/http.js";
import { recommend } from "./ai.service.js";

export const aiRoutes = Router();

aiRoutes.post(
  "/recommend",
  rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "That is a lot of questions. Please wait a minute" },
  }),
  handle(async (req) => {
    const { query } = parse(
      z.object({
        query: z
          .string()
          .trim()
          .min(5, "Tell us a little more about what you need")
          .max(400, "Please keep it under 400 characters"),
      }),
      req.body,
    );
    return recommend(query);
  }),
);
