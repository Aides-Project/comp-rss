# RSS

## Overview

Follow public RSS and Atom feeds in an Aides Area. Read what the publisher
included in each entry, or select one article in Chat for a summary with a
source citation. Aides does not fetch the original article or remote images.

## Features

- Group subscriptions, search a feed and filter by unread or favorite status.
- Open a specific version of an entry in **Feed reader**. If the entry has
  changed, refresh the list and select it again.
- See an unread count for up to five recent entries in **Recent articles**.
  The count is unknown when the saved feed or reading history is unavailable.
- Refresh on demand or approve a separate schedule. Opening the reader or
  widget uses a cached snapshot without contacting the publisher.
- Review the feed address, article dates and original links on a temporary
  Chat card. A title search shows no excerpt. A separately approved read
  can show an excerpt for the selected version only. Opening a card does
  not fetch an article, load images or mark it as read.
- Use the reader, widget and Chat labels in English (default) or Simplified Chinese.

## Getting started

1. Install RSS from the signed official catalog in Aides. Add it to an Area.
2. Set up **Public feed** with the full HTTPS URL of one feed. Choose a
   dedicated **reading** dataset for that subscription.
3. Connect **Feed reader** to that feed. Allow reading its settings and
   article marks. Choose **Refresh feed** with the search field empty,
   select an entry and choose **Read article**.
4. Optionally connect **Recent articles** to the same feed and dataset.
   Allow edits if you want to save favorites, reading status or preferences.

## Examples

In **Feed reader**, search for “trains”, open an entry and mark it as a
favorite. Select **Favorites only** to find it again.

In Chat, select the connector and **Summarize a feed article**. Ask “Which
titles in this feed mention trains?” Choose one result by title and date,
then ask “Summarize the selected entry and cite the source and original link
if available.” The Skill can return up to five titles or one excerpt of up to
4,096 bytes. Check the source before relying on a summary. Feed content is
untrusted and the excerpt may be incomplete.

Cards are read-only and limited to the requesting device. Use **Open in
component** when the reader is connected to the same feed. If an entry has
changed, select the current version again before requesting an excerpt.
After expiry or revocation, an old card cannot refresh the feed. A new
request requires current access. The source panel can show article titles,
domains and available dates without opening the linked pages.

## Requirements

Use an Aides client and server at version 0.8.3 or later with the RSS host
v1 profile, native reader and Chat summary support (`chatSummary:1`).
Chat summaries need a configured model. No feed account is required.

Use a direct public HTTPS feed URL with an ASCII domain and the default port.
The host checks the address, DNS and destination. Redirects, credentials,
tracking parameters, private feeds and login pages are unsupported. The
host blocks external entities, tracking media and scripts.

## Permissions

- **Feed access.** Authorize one URL per connector binding. Each Chat title
  search (`find`) or extraction (`extract`) requests that feed once. Grant
  extraction separately for the selected entry and version. The host filters
  titles locally, so the publisher never receives your query. Cloud model
  use requires separate approval.
- **Reading history.** Grant read access for preferences and article marks,
  and management access only to change or clear them. The dataset holds
  the URL, group, retention preference, source-specific article IDs, read
  flags and favorites. It contains no titles or article bodies. A shared
  dataset grants access across its records, so use one dataset per feed.
- **Background refresh.** For the optional `refresh` rule, select the same
  feed URL and approve network access, schedule, time zone and request
  budget for that rule only. Leave the model unset. You can run an approved
  rule immediately from its host control.

Unsubscribe in Aides to revoke the feed and scheduled reads. Keep reading
history by default or separately confirm erasing that source’s preferences
and marks. Changing a group or retention preference alone never revokes
access or deletes data. Removing a binding or installation preserves the
dataset. Retained history grants no feed access. To reuse it, explicitly
grant the same dataset to the same feed in the same Area. Use the host’s
dataset export for a backup.

## Development

Use Node 24.12 or newer and an absolute path to a reviewed checkout of the
components CLI that supports Chat summaries. The release workflow pins
must be updated together after a compatible revision is published. Use only
an isolated debug workspace with synthetic data for local archives.

~~~sh
export AIDES_COMPONENT_CLI="$PWD/../components/cli/index.mts"
for check in inspect validate locales test
do
  node "$AIDES_COMPONENT_CLI" "$check" component || exit 1
done
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/*.zip dist/*.sha256
~~~

### Refresh and retention

The `timeline` operation refreshes the in-memory snapshot with an empty
query or filters the response locally for a search. The host labels
`cached` as outbound under the shared service capability, but the operation
performs no request. An ETag permits a conditional GET. A 304 preserves
entries. A 429 or 503 delays the next attempt. A failed refresh may leave a
stale snapshot. Only approved rule snapshots survive host restarts.

The reader uses the exact approved URL for state queries. Missing publication
times stay unknown. Duplicate entries collapse by identifier or canonical
link within a feed. Without either, changed content may get a new identifier.

Edits require the current dataset revision and the observed record version
for existing rows. Reload on conflict. Check the receipt and read back the
row before retrying an uncertain edit. Version 1 is the initial schema.
Future changes require a verified copy and a tested rollback. Leave
incompatible older versions read-only.

### Reader and widget checks

Keep the `field.*` and `ui.*` messages even when the CLI reports them unused.
Native controls and Chat cards look them up by name. Set `AIDES_DESKTOP` to an isolated debug
build and preview both languages for each supported state.

~~~sh
node "$AIDES_COMPONENT_CLI" preview component views/reader.json normal test/fixtures/reader.json zh-Hans
node "$AIDES_COMPONENT_CLI" preview component widgets/unread.json normal test/fixtures/widget.json en
~~~

For lifecycle checks, set `AIDES_DEBUG_SERVER` to an absolute path to a
disposable debug build with RSS, sync v1, Chat summaries and source-specific
removal. Run `node test/isolated.mjs` after the CLI checks. It starts a temporary loopback
server, pairs two synthetic devices, checks the ZIP, permissions, reviews,
records, revocation and removal, then deletes the temporary workspace.
It refuses foreground network reviews and creates a future schedule to
check authorization and cancellation. Use the host’s local RSS transport
tests for XML parsing, conditional responses and article rendering.

## Contributing

Follow the [contribution guide](CONTRIBUTING.md) and
[development checklist](AGENTS.md). Include a synthetic regression case,
permission changes, compatibility and the verified ZIP digest. Keep both
workflow revisions aligned and verify publisher support before release.
GitHub Releases provide release notes only. Production installations use
the official signed catalog. Independent forks need their own grants.

## License

[MIT](LICENSE). Retain the copyright and permission notice in copies.
