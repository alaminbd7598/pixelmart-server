import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { BlobNotFoundError, del, head, issueSignedToken, presignUrl, put } from "@vercel/blob";
import type { Request } from "express";
import type { ObjectId } from "mongodb";
import { env } from "../../config/env.js";
import { ApiError, badRequest } from "../../utils/http.js";

/** Only packaged or document formats that buyers can safely download. */
export const FILE_TYPES = ["zip", "rar", "7z", "pdf", "epub", "psd", "ai", "pptx", "fig"] as const;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

type IssueSignedTokenOptions = Parameters<typeof issueSignedToken>[0];

const UPLOAD_MINUTES = 15;
const DOWNLOAD_MINUTES = 5;

export const extensionOf = (name: string) => path.extname(name).slice(1).toLowerCase();

export function assertAllowedFile(name: string, size: number) {
  if (!(FILE_TYPES as readonly string[]).includes(extensionOf(name))) {
    throw badRequest(`This file type is not allowed. Use one of: ${FILE_TYPES.join(", ")}`);
  }
  if (size <= 0) throw badRequest("The product file is empty");
  if (size > MAX_FILE_BYTES) throw badRequest("The product file must be 100 MB or smaller");
}

/** The seller's id is part of the key, so a seller can only attach files they uploaded. */
export const sellerPrefix = (sellerId: ObjectId) => `products/${sellerId.toHexString()}/`;

export function newFileKey(sellerId: ObjectId, name: string) {
  const extension = extensionOf(name);
  const base =
    path
      .basename(name, path.extname(name))
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "product";
  return `${sellerPrefix(sellerId)}${randomBytes(12).toString("hex")}/${base}.${extension}`;
}

/**
 * After a pause, a sleeping function can hold a dead connection to the store, and a request on
 * it never answers. Each try is limited to a few seconds and the second one connects again.
 */
async function signedToken(options: IssueSignedTokenOptions) {
  try {
    return await issueSignedToken({ ...options, abortSignal: AbortSignal.timeout(6_000) });
  } catch (error) {
    console.error("The file store did not answer, trying again", error);
    return issueSignedToken({ ...options, abortSignal: AbortSignal.timeout(10_000) });
  }
}

export async function createUploadUrl(key: string, size: number, req: Request) {
  if (!env.hasBlobStore) return localUrl("put", key, UPLOAD_MINUTES, req);
  const validUntil = Date.now() + UPLOAD_MINUTES * 60_000;
  const token = await signedToken({
    pathname: key,
    operations: ["put"],
    maximumSizeInBytes: size,
    validUntil,
  });
  const { presignedUrl } = await presignUrl(token, {
    operation: "put",
    pathname: key,
    access: "private",
    maximumSizeInBytes: size,
    addRandomSuffix: false,
    allowOverwrite: false,
    validUntil,
  });
  return presignedUrl;
}

/** A link that works for a few minutes. It is created only after ownership was checked. */
export async function createDownloadUrl(key: string, req: Request) {
  if (!env.hasBlobStore) return localUrl("get", key, DOWNLOAD_MINUTES, req);
  const validUntil = Date.now() + DOWNLOAD_MINUTES * 60_000;
  const token = await signedToken({ pathname: key, operations: ["get"], validUntil });
  const { presignedUrl } = await presignUrl(token, {
    operation: "get",
    pathname: key,
    access: "private",
    validUntil,
  });
  return presignedUrl;
}

export async function storedFileSize(key: string): Promise<number | null> {
  try {
    if (!env.hasBlobStore) return (await stat(localPath(key))).size;
    return (await head(key, { abortSignal: AbortSignal.timeout(10_000) })).size;
  } catch (error) {
    const missing =
      error instanceof BlobNotFoundError || (error as NodeJS.ErrnoException).code === "ENOENT";
    if (missing) return null;
    throw error;
  }
}

/** Used by the setup script. Sellers upload straight from the browser instead. */
export async function storeFile(key: string, body: Buffer) {
  if (!env.hasBlobStore) return writeLocal(key, body);
  await put(key, body, { access: "private", addRandomSuffix: false, allowOverwrite: true });
}

export async function removeFile(key: string) {
  try {
    if (env.hasBlobStore) await del(key);
    else await rm(localPath(key), { force: true });
  } catch (error) {
    console.error("Could not remove a stored file", error);
  }
}

/* ---------- Local development storage (never used in production) ---------- */

const LOCAL_ROOT = path.resolve(".uploads");
const localSecret = randomBytes(32);

function localPath(key: string) {
  const target = path.resolve(LOCAL_ROOT, key);
  if (!target.startsWith(LOCAL_ROOT + path.sep)) throw badRequest("Invalid file key");
  return target;
}

const sign = (value: string) => createHmac("sha256", localSecret).update(value).digest("hex");

function localUrl(operation: "get" | "put", key: string, minutes: number, req: Request) {
  if (env.isProduction) {
    throw new ApiError(503, "File storage is not configured on the server", "STORAGE_MISSING");
  }
  const expires = Date.now() + minutes * 60_000;
  const query = new URLSearchParams({
    key,
    expires: String(expires),
    signature: sign(`${operation}:${key}:${expires}`),
  });
  return `${req.protocol}://${req.get("host")}/api/v1/uploads/local?${query}`;
}

export function checkLocalUrl(operation: "get" | "put", query: Request["query"]) {
  const { key, expires, signature } = query as Record<string, string>;
  const expected = Buffer.from(sign(`${operation}:${key}:${expires}`));
  const actual = Buffer.from(String(signature));
  const valid = expected.length === actual.length && timingSafeEqual(expected, actual);
  if (env.isProduction || !valid || Number(expires) < Date.now()) {
    throw new ApiError(403, "This file link has expired", "LINK_EXPIRED");
  }
  return key!;
}

export async function writeLocal(key: string, body: Buffer) {
  await mkdir(path.dirname(localPath(key)), { recursive: true });
  await writeFile(localPath(key), body);
}

export const readLocal = (key: string) => readFile(localPath(key));
