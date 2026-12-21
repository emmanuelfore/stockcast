# StockDisplay

StockDisplay is a local-first wholesale clothing signage platform. The current build has a .NET 10 API, SQLite application database, React/TypeScript admin and TV screens, SignalR updates with SSE/polling fallback, and a configurable **read-only** SQL Server integration. It starts with 60 fictional products so it can be demonstrated before visiting a client.

## Start the demo on Windows

Run from this repository:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-platform.ps1
```

Open `http://127.0.0.1:8080/admin`, create an administrator password of at least 12 characters, sign in, then open **TV Preview**. The default data location is `%LOCALAPPDATA%\StockDisplay`; set `STOCKDISPLAY_DATA` to a persistent alternative before launch. The `.tools` folder contains local .NET and Node installations on this computer and is ignored by Git. If those tools are absent on another computer, install .NET 10 SDK and Node LTS first.

For a TV on the same private LAN, launch with `-BindAddress <computer-LAN-IP>` and open `http://<computer-LAN-IP>:8080/display`. Permit that TCP port through the Windows firewall for the **private** network only. This build's browser display endpoint is not yet paired or token protected; do not expose the port to the internet or an untrusted LAN.

## Client package for Windows

On the build computer, run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package-windows.ps1
```

This builds `outputs/StockDisplay-Setup-win-x64.exe` and a portable ZIP. The Windows x64 package includes the .NET runtime and the built frontend; client computers do not need .NET or Node installed. The per-user installer creates Start Menu shortcuts for the local admin page, a private-LAN TV mode, and stopping the server. Uninstall removes the program but leaves `%LOCALAPPDATA%\StockDisplay` data in place. If NSIS cannot run on the build machine, the script builds an equivalent self-contained setup launcher with the local .NET SDK.

The installer is currently unsigned. Sign the setup executable with the product's code-signing certificate before broad client distribution. LAN TV mode is for a trusted private shop network only; display pairing and HTTPS still need to be added before unrestricted production use.

## Demo walkthrough

1. Open the admin studio and TV preview side by side.
2. Sell out a product from Products. It immediately leaves the eligible TV manifest.
3. Restock it. It becomes eligible again.
4. Upload a JPEG, PNG, or WebP replacement photo and change the display template.
5. Disconnect demo inventory and observe the branded fallback; reconnect to resume.

Demo images are generated local illustrations. They are not product photography. No cloud service or SQL Server is required for this walkthrough.

## Connect to a client's SQL Server

1. Create or obtain a SQL Server login with **SELECT-only** permissions to the verified product, price, and stock objects. For Windows authentication, the backend process identity needs those rights.
2. In **Database Setup**, enter the host or IP, optional named instance or explicit port, database, authentication, timeout, and encryption settings. Use the connection test before saving. No port is assumed.
3. Discover the live schema. Select product and stock tables or views and map the columns. The app does not assume an Aronium schema or modify Aronium.
4. Preview the mapped products and stock. Save the mapping.
5. Compare at least **two known product IDs and stock quantities** against the POS. Activation is blocked until both match.
6. Activate live mode. An initial full successful snapshot is required before the mode switch. Later syncs run every 15 seconds. Failed syncs preserve the last snapshot; after the configured freshness window (120 seconds by default) the TV shows the fallback.

The stock quantity column is summed per product. If the client's system calculates stock from movements with more complex rules, identify an existing read-only stock view before activation. Do not create or alter objects in the Aronium database as part of setup. Credentials are protected with Windows DPAPI and never returned from the API. Keep the backend under the same Windows user identity so it can decrypt saved credentials.

## Architecture

- `backend/StockDisplay.Api`: ASP.NET Core 10 API, EF Core SQLite application store, Microsoft.Data.SqlClient + Dapper external reads, background sync, SignalR, OpenAPI JSON.
- `frontend/web`: React, TypeScript, Vite, Tailwind, TanStack Query, React Hook Form, Zod, Motion, Lucide.
- `android-tv`: Kotlin Android TV WebView player. Manual server entry is implemented. Pairing and offline caching are still outstanding.
- `frontend/expo-tools`: project-local Expo CLI, available for later mobile work; Expo is not used for the Android TV player.
- `backend/server.mjs` and legacy `frontend/*.js`: earlier standalone Node demo retained as a fallback, not the primary platform.

## Build and tests

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-platform.ps1
node --test
node scripts/dotnet-smoke.mjs
powershell -ExecutionPolicy Bypass -File scripts/build-android.ps1
```

The .NET smoke test uses a temporary SQLite database and checks startup, auth, 60 products, sellout/restock, SQL validation, and the admin route. A successful test connection to an actual Aronium database is still required at the client site.

## Android TV

After the Android SDK, JDK 17, and Gradle are installed, `scripts/build-android.ps1` builds `android-tv/app/build/outputs/apk/debug/app-debug.apk`. The app accepts a local server URL and loads `/display` in a restricted WebView. The Android build status is recorded in `documentation/IMPLEMENTATION_STATUS.md`. Auto-discovery, pairing, content cache, and boot launch have not yet been added.

## Security and deployment limits

The API binds to loopback by default. Admin writes require a cookie session, with PBKDF2 password hashing and rate limits on login and SQL connection tests. SQL connections use read-only intent, but the **SELECT-only SQL account is the security boundary**. Live product images and advertising settings stay in SQLite and are not overwritten by sync.

This is ready for a **controlled demo**, but not a production rollout. The browser TV endpoint is unauthenticated, LAN HTTP is unencrypted, and display pairing, roles, backups, Windows Service packaging, and full Android device verification remain. Back up the SQLite database, `images/`, and `keys/` together while stopped; portable restoration of DPAPI-protected SQL credentials requires reconfiguration on the destination Windows user account.

See [Quick Start](documentation/QUICK_START.md) and [Implementation Status](documentation/IMPLEMENTATION_STATUS.md).
