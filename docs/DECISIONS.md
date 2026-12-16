# Decisions

## Outsiders get 404, channel non-members get 403
A user outside the workspace gets 404 on files, so the API doesn't reveal that a workspace or file exists. A workspace member who hasn't joined the channel gets 403. Pinned by `test_download_by_workspace_outsider_is_blocked`.

## Files are stored in Postgres
File bytes live in `Attachment.data` on Neon, with a 5 MB limit. Exactly 5 MB is accepted and 5 MB + 1 byte returns 413. Uploads survive Render redeploys because they don't touch Render's disk. Moving to object storage is a later capacity decision, not a durability fix.

## Tests go through HTTP only
Tests call the API, not the database, so they keep working if file storage changes.

## Login card zoom
`zoom: Z` is applied to the card, not the full-page wrapper. The wrapper is a plain `100vh` grid, which centers the same way in every browser.