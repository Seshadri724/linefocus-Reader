# Privacy — Verify It Yourself in DevTools

LineFocus is built so you do not have to take our word for it. Every opened PDF stays strictly in your browser's memory.

## 30-Second DevTools Verification

1. Open LineFocus in Chrome, Edge, or Firefox.
2. Open DevTools (`F12` or `Cmd+Option+I`) and select the **Network** tab.
3. Click **Clear** (the circle-slash icon) and enable **Preserve log**.
4. Optionally check **Offline** in the Network throttling dropdown.
5. Open any local PDF from your computer and step through pages, change themes, zoom, and toggle the Manual Ruler.
6. Inspect the **Network** tab: you will see **zero** outbound requests for your PDF, zero analytics beacons, and zero third-party font or CDN calls.

## Deleting All Local Data

Click **Options → Clear all local data** in the toolbar to wipe the `linefocus-reader-db` IndexedDB store (all saved reading positions, fingerprints, bookmarks, and preferences) plus cached OPFS recent books immediately.
