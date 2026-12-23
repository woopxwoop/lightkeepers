/** Request validation for connecting the companion app (ADR-0037). */
import { error } from "@sveltejs/kit";
import { MAX_APP_NAME_LENGTH } from "#lib/app/app-connect.js";

/** A code, verifier or challenge: 32 bytes in base64url. */
export function requireConnectSecret(value: unknown, name: string): string {
  if (typeof value !== "string" || !/^[\w-]{43}$/.test(value)) {
    throw error(400, `Invalid ${name}.`);
  }
  return value;
}

/** The name the player gives a computer. */
export function requireAppName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > MAX_APP_NAME_LENGTH || /\p{C}/u.test(name)) {
    throw error(400, `Name must be 1 to ${MAX_APP_NAME_LENGTH} characters.`);
  }
  return name;
}

export function requireAppId(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
  ) {
    throw error(400, "Invalid app.");
  }
  return value;
}
