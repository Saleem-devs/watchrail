# Watchrail

An open-source, self-hostable uptime-monitoring and incident-communication platform for developers and software teams. It periodically checks HTTP services, records their availability and response time, detects outages and recoveries, notifies operators, and publishes service health through status pages.

In development

## Status-page email subscriptions

Published pages offer verified, page-wide email subscriptions. Apply database migration
`0065` and corrective migration `0066` before restarting the updated API and worker. Subscriber emails use the existing
SMTP configuration and `AUTH_EMAIL_*` encryption keyring; retain retired keys while stored
subscriber records or deliveries still reference them. Set `FRONTEND_URL` to the public
frontend origin (required by the worker in production).

Subscribers receive future public incident openings, updates and resolutions, plus maintenance
schedule announcements, edits, cancellations and publication withdrawals. This release does
not send reminders at each maintenance occurrence's start or end. Events snapshot public
content in the source transaction; operator notification silence does not silence public
communications. Monitor health and measured uptime are unchanged.

Confirmation links expire after 24 hours. Verification and unsubscribe require an explicit
action; following an email link alone does not mutate state. Addresses and email-link tokens
are encrypted at rest, with hashed lookup tokens. Pending deliveries are checked again before
dispatch, and old subscription generations cannot resume sending after resubscription.
Delivery is at-least-once: SMTP ambiguity can still cause duplicates, and already-accepted
messages cannot be recalled. Unpublishing suppresses queued messages without replaying them
when the page is republished.

Public subscription requests use shared database limits: 30 requests per IP/hour, five per
address/hour, 100 per page/hour, and a 60-second resend cooldown. No existing-subscriber lookup
is exposed. Set `API_TRUSTED_PROXIES` to the exact Next.js/reverse-proxy source IPs or narrow CIDRs
(comma-separated). Empty trusts no proxies; booleans, hop counts and /0 ranges are rejected.
For local Next.js development use `127.0.0.1/32,::1/128`. Production must use its actual
proxy topology. The public ingress must overwrite untrusted forwarding headers and each
trusted subsequent proxy must append its observed peer; restrict direct access to internal
proxies. Do not trust an entire client network. The API walks from the socket peer to the
nearest untrusted hop; untrusted socket peers cannot select their bucket using forwarded headers.
Bare ASCII mailboxes only are accepted: no display names, comments or lists. Canonical
trimmed/lowercase addresses drive identity, limits and SMTP; legacy malformed recipients
are dead-lettered without sending. Migration `0066` serializes public-event capture with
publication changes and includes weekdays/effective dates in recurring maintenance emails. Subscriber records and delivery evidence currently remain until
the status page is deleted; automated retention and subscriber administration are follow-up work.

### Status-page custom domains

The optional self-hosted custom-domain setup uses verified customer subdomains and Caddy HTTPS behind the existing ingress proxy. See [deployment, eligibility, renewal and acceptance instructions](deploy/status-domains/README.md). Public production acceptance requires configured DNS and a reviewed proxy cutover.

### Status-page appearance

Apply migration `0069` before starting the updated API. In **Status pages**, create or edit a page and open its **Appearance** section. **System** follows each visitor’s device preference and is the default for existing and new pages. **Light** and **Dark** set a fixed theme for that page’s overview, incident history, incident details, and subscription form.

Set **Favicon URL** to a publicly accessible HTTPS image. To host an icon with Watchrail, include the image directly in `apps/web/public/status-favicons/` when deploying the web app and enter its path, for example `/status-favicons/icon.png`. Visitors fetch it from the primary `FRONTEND_URL` even on a custom domain. The shipped `/billflow-logo.png` and `/watchrail-mark.svg` paths also work. An empty field or a previously saved unsupported path uses the Watchrail tab icon. The header logo is configured separately.

## Embeddable status badges

Open a published status page in the dashboard and select **Copy Markdown**. Paste the snippet into a README or documentation page. The badge links to the public status page and shows its overall status, including maintenance, outages, and unavailable monitoring evidence.

The image URL is `/status/<slug>/badge.svg` on the shared frontend, or `/badge.svg` on that page’s verified, routed custom hostname. Each request reads the published page. Unpublishing the page makes subsequent badge requests return HTTP 404. Watchrail sends `Cache-Control: no-store`; how often an external site requests the image depends on its image proxy and the viewer’s browser.

## Workspace audit log

Open **Workspace → Audit log** as a workspace owner or admin to see who changed a resource and when. Filter by resource type or load older events. Timestamps are shown in UTC. API credential activity on monitors identifies both the owning account and the credential ID. Account IDs remain available when a display name is missing.

The log covers monitor creation, configuration changes, pauses, resumes and archival, API credential creation and revocation, workspace secret changes, maintenance window changes, operator actions on incidents, and manual status-page incident publications and updates. Entries contain resource identifiers and display names. Secret values, credential tokens, monitor configuration, and free-text incident messages are excluded.

Apply migration `0070` before starting the updated API. It imports existing secret, maintenance, incident-action and status-page incident records. Those sources identify the account but do not distinguish a session from an API credential. Monitor and API credential history starts with the updated writer. To capture every mutation from cutover, drain and stop old API writers before applying the migration, then resume writes on the updated API.

## Workspace usage

Open **Workspace → Usage** as an owner or admin to see the current inventory across the workspace's projects and successful notification deliveries this UTC calendar month. Monitors include enabled and paused monitors. Expand **Monitor types** for the heartbeat, domain expiry, and other protocol counts. Team seats count current members against the membership limit. Probe locations count active custom locations. Subscriber counts include one confirmed subscription per email address per status page.

The monthly total includes successful incident, reminder, and test deliveries to notification channels, plus incident and maintenance updates delivered to status-page subscribers. A channel delivery addressed to multiple recipients counts once. Each subscriber update counts once per subscription. Retries contribute only when the delivery succeeds. The History limits section shows how long resolved incidents appear on public pages and how many confirmed DNS changes Watchrail retains per monitor.

Apply migration `0071` before starting the updated API. It seeds the current month from successful delivery records still present at upgrade. Once installed, it records successful deliveries in the same transaction as completion and preserves the monthly count when source records are deleted. The backfill pauses outbox writes while it scans the two delivery tables. Allow for their size when scheduling the migration.
