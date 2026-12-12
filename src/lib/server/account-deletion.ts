/**
 * Account deletion (Settings → Delete account). Better Auth's
 * `POST /delete-user` removes the user, sessions and linked providers; this
 * adds the app's own rows, which go first: if they can't be deleted the
 * account stays, so nobody is told their data is gone when it isn't.
 *
 * Better Auth itself requires a recent sign-in (`freshAge`, one day).
 *
 * No `$env` imports: `auth.ts` passes the real delete, tests pass a fake.
 */
export function accountDeletion(
  deleteAccountData: (userId: string) => Promise<void>,
) {
  return {
    enabled: true,
    beforeDelete: (user: { id: string }) => deleteAccountData(user.id),
  };
}
