# Demo quick start

On this Windows computer, run from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-platform.ps1
```

Open `http://127.0.0.1:8080/admin`, create the administrator password, sign in, and select **Open TV Preview**. Sell out and restock a product from **Products** to see live stock changes.

For a television on the same trusted private LAN, restart with:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-platform.ps1 -BindAddress 192.168.1.100
```

Replace the address with the computer's actual LAN IP. Open `http://192.168.1.100:8080/display` on the TV and allow TCP 8080 through the firewall on the private network. The TV endpoint is not yet authenticated, so keep it off untrusted networks.

The local demo needs no internet after its build and no Aronium database. To connect at a client site, use **Database Setup** and validate two known stock examples before enabling live mode.
