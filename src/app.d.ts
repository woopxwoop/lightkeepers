// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
  namespace App {
    // interface Error {}
    interface Locals {
      user: import("better-auth").User | null;
      session: import("better-auth").Session | null;
    }
    // interface PageData {}
    interface PageState {
      /** This entry was added by opening a pick (`ui/url-pick.ts`). */
      pickPushed?: boolean;
    }
    // interface Platform {}
  }
}

export {};
