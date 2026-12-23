# RSS

Read a public RSS or Atom feed in Aides. Select one full public HTTPS feed URL per connector in the current Area. Use an ASCII domain and the default HTTPS port. The host validates the address, DNS and destination and refuses redirects. Credentials, tracking parameters, private feeds and login pages are unsupported. The feed must supply the text. Aides does not fetch original articles or remote images.

In Chat, select this connector and the digest Skill. Ask for matching titles, choose a specific article and ask for a summary with sources. Grant **find** for the title search, and **extract** separately for one selected version. The host sends one request to the approved feed per search or extraction. Matching happens on the host. Cloud use requires separate approval. Agent results contain up to five titles per search or one excerpt of up to 4096 bytes. Treat all content as untrusted and check the cited source. A changed entry needs a new selection.

## Development

Use Node 24.12 or newer and an absolute path to a reviewed checkout of the components CLI. The client and server need Aides 0.8.0 or newer and the RSS host v1 profile. Use only an isolated debug workspace with synthetic data for local archives. Production installs use the signed official catalog.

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

The shared workflows use the same pinned revision. Before a release, verify the revision supports this host contract and the approved publisher accepts the archive. An independent fork needs its own grants.

## Refresh and retention

Choose **timeline** for a manual refresh. An empty search refreshes the in-memory snapshot. A search filters the returned feed on the host without sending your query to the publisher. A separate **refresh** rule can update the feed in the background. Set the same source URL as the resource, approve the network, schedule, time zone and budget for this rule only. Do not attach a model. Run an existing rule now through its host control. An ETag allows a conditional GET. A 304 preserves entries. A 429 or 503 delays the next attempt. A failed refresh can leave a stale snapshot. Only authorized rule snapshots survive host restarts.

Use a dedicated **reading** dataset for each subscription. Enable read access for article marks and settings. Grant management only to edit them. The dataset stores the URL, group, retention preference, source-scoped article IDs, read and favorite flags. It contains no titles or bodies. Editing requires the current dataset revision and the current record version for an existing row. Reload after a conflict. Inspect the receipt and read back the row before retrying any uncertain edit.

Aides keeps the dataset when a binding or installation is removed. Retained marks grant no feed access. Reuse them by deliberately granting the same dataset to the same feed in the same Area. Use the host dataset export for a backup. Version 1 is the initial schema, with no migration. A future schema change requires a verified copy and a tested rollback. Leave incompatible older versions read-only.

## Reader and widget

Bind **Feed reader** and **Recent articles** to the chosen connector. Use a client with the native RSS reader. Its template gets the source from the approved binding. The native reader supplies that exact URL for state queries and passes the observed row version on updates. Use groups to organize feeds, search a feed, filter unread or favorite entries, and open a specific version to view the publisher's text. External entities, tracking media and scripts are blocked by the host. Missing publication times stay unknown. Duplicate entries collapse by identifier or canonical link within a feed. If neither is present, a change to the published content can create a new identifier.

The widget reads cached metadata and same-source marks. Its count applies to at most five recent articles. Missing history or a missing snapshot means the count is unknown. Opening a page or widget never refreshes a remote feed automatically. The host labels the cached service operation as outbound under the shared service capability, but this operation performs no request.

Unsubscribe in the host to revoke the feed and its scheduled reads. Keep reading history by default or separately confirm erasing this source's preferences and article marks. A group edit or a retention preference alone never revokes access or deletes data. Separate subscriptions should have separate datasets. Granting access to a shared dataset authorizes its records across that dataset.

The native pages use English by default and include Simplified Chinese. Keep the ui.* messages even when the CLI reports them unused. The native RSS controls read them by name. To check both languages, set AIDES_DESKTOP to an isolated debug build and run the following for each state supported by the preview tool.

~~~sh
node "$AIDES_COMPONENT_CLI" preview component views/reader.json normal test/fixtures/reader.json zh-Hans
node "$AIDES_COMPONENT_CLI" preview component widgets/unread.json normal test/fixtures/widget.json en
~~~

For a lifecycle test set AIDES_DEBUG_SERVER to an absolute path to a disposable debug build with RSS, sync v1 and source-specific removal. Run `node test/isolated.mjs` after the CLI checks. It starts a temporary loopback server, pairs two synthetic devices, checks the actual ZIP, permissions, reviews, records, revocation and removal, then deletes its temporary workspace. It refuses foreground network reviews and creates a future schedule to check authorization and cancellation. Use the host's local RSS transport tests for XML parsing, conditional responses and article rendering.
