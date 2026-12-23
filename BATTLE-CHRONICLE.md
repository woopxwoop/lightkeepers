# Battle Chronicle refresh

A local tool that saves your HoYoLAB teams to a file, to compare with what the
companion reads from the game. The site doesn't import the file.

Windows refresh uses a dedicated Chromium profile for normal HoYoLAB sign-in.
Chromium keeps the local session so the next refresh can reuse it. The helper
reads response bodies from the Genshin game-record API and writes a new JSON
file containing the game server, the refresh time, schedule IDs and closing
times, results, enemy names, the character IDs used, and the character IDs the
account owns. It takes the server from the request address, which also carries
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

## Verification

- `pnpm test:unit` checks that the decoder discards unrelated fields and that
  the refresh proxy rejects Lightkeepers, loopback destinations, and other
  origins outside the allowlist.
- The **Build Battle Chronicle helper** workflow packages the Windows helper,
  runtime, and browser, then attests the ZIP. Verify the downloaded ZIP before
  extraction against the repository that built it:

  ```powershell
  gh attestation verify battle-chronicle-helper-windows.zip -R woopxwoop/lightkeepers --signer-workflow woopxwoop/lightkeepers/.github/workflows/battle-chronicle-helper.yml
  ```

  The extracted `refresh.cmd` accepts a new output file path. The attestation
  identifies the source and build for this helper archive.
