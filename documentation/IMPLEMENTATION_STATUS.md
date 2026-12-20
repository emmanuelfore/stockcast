# Implementation status — 20 December 2026

## Built and tested

- .NET 10 SDK installed locally; ASP.NET Core API compiles with zero warnings.
- Node LTS with npm installed locally; React/TypeScript/Vite/Tailwind frontend builds.
- Expo CLI installed project-locally and reports version 58.1.26; not used for TV playback.
- .NET smoke test passes: startup, admin setup/login, 60 products, stock-out, restock, invalid SQL configuration rejection, and admin page response.
- Legacy Node demo tests pass.
- SQL Server connector supports server or IP, named instance or port, SQL or Windows authentication, encryption options, timeouts, read-only schema discovery, validated table/column mapping, preview, two known stock checks, successful initial snapshot, and 15-second background sync. Credentials use Windows DPAPI.
- Demo and live inventory use separate source IDs. Stock and price changes do not overwrite local images or advertising settings. Failed syncs do not mark products missing. Stale inventory falls back after the configured maximum age.

## Requires on-site verification

- The actual Aronium schema is unknown. The client must run the connection test, select the real product/stock objects, and validate stock examples. No live SQL Server test has been performed here.
- Android APK build and physical TV playback: status depends on finishing Android SDK/JDK/Gradle installation and build. Check the final response or run `scripts/build-android.ps1`.
- Visual browser interaction in this sandbox. HTTP route and frontend build checks passed, but the interactive browser could not reach the sandboxed local server.

## Outstanding before production deployment

- Authenticated display pairing and revocable display tokens; the TV endpoint is public on the bound LAN address.
- HTTPS or managed trusted-LAN transport, admin/staff roles, audit logging, backup/restore UI, Windows Service installer, image decoding/optimization, campaign and collection editors, grouping/variants, analytics, schedules, and multi-display policy.
- More flexible read-only stock query mapping where an existing view cannot provide the verified available quantity.
- Automated integration test against a representative SQL Server database and end-to-end Android TV device test.

The current deliverable supports a controlled demonstration tomorrow. It is not yet approved for an unrestricted production rollout.
