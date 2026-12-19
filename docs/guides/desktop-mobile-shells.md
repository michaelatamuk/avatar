# Desktop and mobile shells

Scaffolds that reuse the Avatar PWA. Toolchains and signing keys are
operator-supplied; builds and OS webview tests were not run in this environment.

## Tauri 2 desktop shell (`shells/tauri/`)

- `package.json` with `tauri dev` / `tauri build`.
- `src-tauri/tauri.conf.json`: main window plus always-on-top transparent desktop
  pet window, tray icon, global shortcut (`CommandOrControl+Shift+A`) and updater
  plugin configuration (`AVATAR_UPDATE_PUBKEY` placeholder and update endpoint).
- `src-tauri/Cargo.toml` and `src-tauri/src/main.rs` minimal Tauri 2 entrypoint.
- Targets: Windows WebView2, macOS WKWebView, Linux WebKitGTK (untested here).

## Capacitor mobile shell (`shells/capacitor/`)

- `capacitor.config.ts` (`appId: ai.avatar.mobile`, `webDir: www`).
- `www/index.html` fallback page; point the shell at your self-hosted Studio URL.
- Reuses the PWA service worker/manifest; iOS background audio is deferred to a
  native audio session.

`GET /api/shells/config` reports both descriptors, scaffold presence, features and
`build_verified: false`.
