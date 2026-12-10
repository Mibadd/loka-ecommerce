import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    public details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function toResponse(e: unknown): Response {
  if (e instanceof AppError) {
    return Response.json({ code: e.code, message: e.message, details: e.details }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return Response.json(
      { code: "VALIDATION_ERROR", message: "Data tidak valid", details: e.issues },
      { status: 422 },
    );
  }
  console.error(e);
  return Response.json({ code: "INTERNAL", message: "Terjadi kesalahan pada server" }, { status: 500 });
}
