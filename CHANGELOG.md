# Changelog

## 1.0.2 — first-run guide and history support

- Show the local first-run consent guide only on new installations; keep all YouTube processing off until explicit opt-in.
- Support the standalone video cards on the YouTube watch history page, while retaining the existing selection safeguards.

## 1.0.1 — privacy update

- Require explicit permission in the popup before handling YouTube page data.
- Keep selection recovery off unless separately enabled and clear its temporary records on withdrawal.

## 1.0.0 — first release

- Preview, copy and export a YouTube video selection; filter and restore supported selections.
- Prevent accidental navigation on course and playlist cards during selection mode, including legacy course cards linked through their first lesson.
- Remove development-only deployment/reload tooling and non-public YouTube queue/playlist commands.
- Export HTML without remote thumbnails. Keep the original development files and history separate.

The original private development version 2.6.0 corresponds to the proposed development milestone 0.17.0. The public repository starts a separate release series.
