# Commentator

Desktop workspace for organizing YouTube video projects, comment drafts, Google channel profiles, and a publication planning queue.

## Desktop app development

Requirements: Node.js 22+ and npm.

```bash
npm install
npm run app:dev
```

## Build installers

```bash
npm run app:win
npm run app:mac
npm run app:linux
```

Installers are written to `release/`.

## GitHub Release

The GitHub Actions workflow builds Windows (x64 NSIS EXE), macOS (DMG), and Linux (AppImage). Run it from Actions → Build installers → Run workflow, keeping the default tag `v1.0.0`, or push a version tag such as `v1.0.0`. After all platform builds succeed, the workflow creates a GitHub Release and attaches the installers.

## Current functionality

- Four sections: Videos, Comments, Accounts, Timings.
- Up to 10 video project profiles.
- Import one-comment-per-line TXT files.
- Browser-local persistence (stored in the Electron app profile on desktop).
- Account/channel profile placeholders.
- Interval planner UI for a manually reviewed workflow.

## Production integration still required

The account form is currently a local placeholder, not a live Google OAuth connection. A production integration needs a Google Cloud project, OAuth consent configuration, secure token handling, and YouTube Data API implementation.

This app does not store Google passwords, rotate accounts, or mass-post comments. Use official OAuth and explicit review for channel actions.
