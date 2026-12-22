# Battle Chronicle refresh and review

Windows refresh uses a dedicated Chromium profile for normal HoYoLAB sign-in.
Chromium keeps the local session so the next refresh can reuse it. The helper
reads response bodies from the Genshin game-record API and writes a new JSON
file containing the game server, schedule IDs, results, enemy names, and
character IDs. It takes the server from the request address, which also carries
the UID, and never saves the UID. It compares UIDs in memory so that switching
accounts partway starts over instead of mixing records. It does not read browser cookies or request
headers. Sign out in the HoYoLAB window to end the
session.

The browser uses a loopback proxy that accepts HTTPS tunnels only to HoYoLAB
and HoYoverse domains. The proxy forwards TLS without reading its contents.
This limits the helper browser's network route. It is separate from any other
browser or Lightkeepers process on the machine.

From the site checkout, run:

```powershell
pnpm exec tsx refresh-battle-chronicle.ts battle-chronicle.json
```

Open **Settings → Import & export → Preview Battle Chronicle** to inspect the
allowed payload. The preview reads the selected file on the device. Clear the
preview to remove it from the page. The JSON file stays where you saved it.

## Verification

- `pnpm test:unit` checks that the decoder discards unrelated fields and that
  the refresh proxy rejects Lightkeepers, loopback destinations, and other
  origins outside the allowlist.
- `pnpm exec playwright test tests/battle-chronicle.spec.ts` checks that opening
  a file in Settings does not make an upload request and that unrelated fields
  never appear in the preview.
- The **Build Battle Chronicle helper** workflow packages the Windows helper,
  runtime, and browser, then attests the ZIP. Verify the downloaded ZIP before
  extraction against the repository that built it:

  ```powershell
  gh attestation verify battle-chronicle-helper-windows.zip -R woopxwoop/lightkeepers --signer-workflow woopxwoop/lightkeepers/.github/workflows/battle-chronicle-helper.yml
  ```

  The extracted `refresh.cmd` accepts a new output file path. The attestation
  identifies the source and build for this helper archive. The companion
  installer will need its own attestation when it bundles the helper.

The companion's build can stage an archive with `scripts/stage-battle-chronicle.ps1`
and the reviewed site commit SHA. For the app integration, launch the installed
helper as the interactive Windows user. Keep the refresh browser out of the
elevated capture process and keep its profile per user.

## Account import

Not built yet. [ADR-0034](adr/0034-battle-records-and-usage.md)
decides what an import stores and how community usage is counted;
`migrations/0006_battle_records.sql` adds the tables. The site owner applies the
migration and generates `database.types.ts` before the site writes that data.

Preview should keep the reviewed payload in memory until the user confirms. The
import request should bind that confirmation to the signed-in Lightkeepers
account, validate and project the same fields again on the server, and write
only that account's records. They stay outside the roster and inventory sync
contract.
