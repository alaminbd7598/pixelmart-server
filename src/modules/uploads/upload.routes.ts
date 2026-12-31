import path from "node:path";
import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { env } from "../../config/env.js";
import { currentUser, verifySeller } from "../../middleware/auth.js";
import { ApiError, badRequest, handle, parse } from "../../utils/http.js";
import {
  assertAllowedFile,
  checkLocalUrl,
  createUploadUrl,
  newFileKey,
  readLocal,
  writeLocal,
} from "./storage.js";

export const uploadRoutes = Router();

const image = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, done) => {
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    if (allowed.includes(file.mimetype)) done(null, true);
    else done(badRequest("Upload a PNG, JPG, WEBP or GIF image"));
  },
});

/** Public because the register form needs it before an account exists, so it is rate limited. */
uploadRoutes.post(
  "/image",
  rateLimit({
    windowMs: 10 * 60_000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many uploads. Please wait a few minutes" },
  }),
  image.single("image"),
  handle(async (req) => {
    if (!req.file) throw badRequest("Choose an image to upload");
    if (!env.imgbbApiKey) {
      throw new ApiError(503, "Image upload is not set up. Paste an image link instead", "NO_IMGBB");
    }
    const form = new FormData();
    form.append("image", req.file.buffer.toString("base64"));
    const response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.imgbbApiKey)}`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as {
      data?: { display_url?: string; url?: string };
      error?: { message?: string; code?: number };
    } | null;
    const url = body?.data?.url ?? body?.data?.display_url;
    if (!response?.ok || !url) {
      console.error(`imgbb answered ${response?.status ?? "nothing"}:`, body?.error?.code, body?.error?.message);
      throw new ApiError(502, "This image could not be uploaded. Try another one, or paste an image link");
    }
    return { url };
  }, 201),
);

/** Step 1 of a product upload. The browser then sends the file straight to private storage. */
uploadRoutes.post(
  "/product-file",
  verifySeller,
  handle(async (req) => {
    const { name, size } = parse(
      z.object({ name: z.string().min(1).max(200), size: z.number().int() }),
      req.body,
    );
    assertAllowedFile(name, size);
    const key = newFileKey(currentUser(req)._id, name);
    return { key, uploadUrl: await createUploadUrl(key, size, req) };
  }, 201),
);

uploadRoutes.put(
  "/local",
  express.raw({ type: () => true, limit: "100mb" }),
  handle(async (req) => {
    await writeLocal(checkLocalUrl("put", req.query), req.body as Buffer);
  }),
);

uploadRoutes.get(
  "/local",
  handle(async (req, res) => {
    const key = checkLocalUrl("get", req.query);
    res.attachment(path.basename(key)).send(await readLocal(key));
  }),
);
