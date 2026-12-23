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
