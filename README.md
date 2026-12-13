# Commentator

A calm, desktop-first workspace for organizing YouTube video projects, comment drafts, Google channel profiles, and a publication planning queue.

## Run locally

```bash
npm install
npm run dev
```

## Current prototype

- Four sections: Videos, Comments, Accounts, Timings.
- Up to 10 video project profiles.
- Import one-comment-per-line TXT files.
- Local persistence in browser storage.
- Google account/channel profile placeholders, including a model for multiple channels per Google identity.
- Interval planner UI for a manually reviewed workflow.

## Important implementation notes

This prototype does **not** store Google passwords, automate account rotation, or mass-post comments. Production Google integration should use OAuth 2.0 and the official YouTube Data API, with explicit user review and compliance with YouTube policies. Brand Accounts should be represented as channels available to the authorized Google identity, not as separate password records.

The current account form is a local placeholder, not a live Google OAuth flow. Add a Google Cloud project, configure OAuth consent and authorized redirect URIs, and implement a secure backend before enabling channel actions.

## Stack

React, TypeScript, Vite, Lucide icons.
