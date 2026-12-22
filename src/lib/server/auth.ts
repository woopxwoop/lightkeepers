import {
  BETTER_AUTH_SECRET,
  BETTER_AUTH_URL,
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
} from "$app/env/private";
import { betterAuth } from "better-auth";
import {
  accountDeletion,
  deleteAccountRows,
} from "#lib/server/account-deletion.js";
import { getPool } from "#lib/server/pool.js";

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing required env: ${name}`);
  return value;
}

function createAuth() {
  const pool = getPool();
  const baseURL = required("BETTER_AUTH_URL", BETTER_AUTH_URL);
  return betterAuth({
    database: pool,
    secret: required("BETTER_AUTH_SECRET", BETTER_AUTH_SECRET),
    baseURL,
    trustedOrigins: [baseURL],
    user: { deleteUser: accountDeletion((id) => deleteAccountRows(pool, id)) },
    socialProviders: {
      google: {
        clientId: required("GOOGLE_CLIENT_ID", GOOGLE_CLIENT_ID),
        clientSecret: required("GOOGLE_CLIENT_SECRET", GOOGLE_CLIENT_SECRET),
      },
      discord: {
        clientId: required("DISCORD_CLIENT_ID", DISCORD_CLIENT_ID),
        clientSecret: required("DISCORD_CLIENT_SECRET", DISCORD_CLIENT_SECRET),
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;

let _auth: Auth | undefined;

/** Lazy so `vite build` does not need private secrets in the image. */
export function getAuth(): Auth {
  return (_auth ??= createAuth());
}
