import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./domain";
export function failure(error: unknown) {
  if (error instanceof AppError)
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  if (error instanceof ZodError)
    return NextResponse.json(
      {
        error: error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      },
      { status: 400 },
    );
  if (error instanceof SyntaxError)
    return NextResponse.json(
      { error: "Invalid JSON request." },
      { status: 400 },
    );
  if (
    typeof error === "object" &&
    error &&
    "code" in error &&
    error.code === "P2002"
  )
    return NextResponse.json(
      {
        error:
          "That record already exists. Asset IDs must be unique in a workspace.",
      },
      { status: 409 },
    );
  console.error(error);
  return NextResponse.json(
    { error: "Unable to complete the request. Please try again." },
    { status: 500 },
  );
}
