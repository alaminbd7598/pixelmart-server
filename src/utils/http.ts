import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ObjectId } from "mongodb";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (message: string) => new ApiError(400, message);
export const forbidden = (message = "You do not have access to this resource") =>
  new ApiError(403, message, "FORBIDDEN");
export const notFound = (what = "Resource") => new ApiError(404, `${what} was not found`);
export const conflict = (message: string) => new ApiError(409, message);

/** Sends whatever the handler returns as `{ success, data }`. */
export function handle(
  fn: (req: Request, res: Response) => Promise<unknown>,
  status = 200,
): RequestHandler {
  return async (req: Request, res: Response, _next: NextFunction) => {
    const data = await fn(req, res);
    if (!res.headersSent) res.status(status).json({ success: true, data: data ?? null });
  };
}

export function toObjectId(value: unknown, what = "Resource"): ObjectId {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) throw notFound(what);
  return new ObjectId(value);
}

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    fields[issue.path.join(".") || "form"] ??= issue.message;
  }
  throw new ApiError(400, Object.values(fields)[0] ?? "Invalid input", "VALIDATION", fields);
}
