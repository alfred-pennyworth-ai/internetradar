# internetradar

A plain static “flight radar” for measured internet paths. Enter a domain or IP and a volunteer probe city (or Globalping magic selector), run a real MTR, then inspect hop latency, estimated locations, internet exchanges and community-mapped underwater cable ways. Shared URLs preserve inputs and the exact measurement ID while Globalping retains it.

Deployed to https://alfred-pennyworth-ai.github.io/internetradar/ by GitHub Pages. No framework, bundler, dependencies, tile server, accounts or API keys.

## Local use

Use Node 22+ and Python 3:

```sh
node scripts/fetch-land.mjs
node scripts/fetch-peeringdb.mjs
node scripts/fetch-cables.mjs
node --test tests/*.test.mjs
python3 -m http.server 8000
```

Visit http://localhost:8000/ . `node scripts/build.mjs` assembles public files into `_site/`. All local asset and data URLs are relative, including under the `/internetradar/` Pages base path. Missing data is reported as unavailable. Fetch failures preserve prior files and exit unsuccessfully with a warning.

## Method and sources

- [Globalping / jsDelivr](https://globalping.io/docs/api.globalping.io): browser POST MTR, one probe, three packets; poll at 500 ms or Retry-After until finished or 30 seconds. The real London → example.com fixture was recorded on 2026-12-08. Probe list populates country-grouped city suggestions. Anonymous quotas and 429 responses are surfaced. Globalping measurements are transient; expired shared links offer re-running with the Trace route button.
- [RIPE NCC IPmap](https://ipmap.ripe.net/): public hop geolocation, maximum 30 lookups per trace with concurrency three and tab session cache. Unknown/private/bogon/unanswered hops stay unknown. Display supplied scores without invented confidence numbers.
- Data from [PeeringDB](https://www.peeringdb.com/), [AUP](https://www.peeringdb.com/aup): five public tables, requests spaced at least three seconds. Exchange coordinates are means of facilities with known coordinates. IPv4 and IPv6 prefixes identify IXP addresses; exchange-coordinate fallback is labelled. A prefix match does not prove facility traversal.
- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), via Overpass. Three underwater communication/telecom selectors; Douglas-Peucker tolerance 0.05° and rounding to three decimals. Ways may be fragments of a cable. Coverage is incomplete and community-mapped. Generated cable JSON is an ODbL derived database with attribution in `about.html`.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/), public domain: 1:110m land from `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson`; locally rendered equirectangular map. Great-circle route interpolation, split at the antimeridian, breaks across unlocated hops.

No TeleGeography data. No fabricated locations or statistics. MTR is affected by ICMP rate limiting, asymmetric paths and hidden MPLS routers. A nearby cable is not proof the route used it. ASN network names absent from the response are marked unavailable. Browser requests go directly to Globalping and IPmap; no measurement storage on our servers. We use PostHog for anonymous usage analytics.

## Refresh and configuration

`.github/workflows/deploy.yml` runs on main pushes, manual dispatch and monthly at `25 4 3 * *` UTC. On push it fetches only missing datasets; scheduled/manual runs refresh exchanges and cables. Land is fetched when missing and persisted. The workflow force-adds generated files, tests before committing updates, builds and deploys in the same run. All three generated JSON files are gitignored and excluded from the initial implementation diff; none is a fabricated seed. They are persisted by the workflow. Source dates and counts come from each JSON file and are displayed on both pages.

Tune cable simplification in `scripts/fetch-cables.mjs`, land simplification in `scripts/fetch-land.mjs`, and browser packet count, timeout, lookup cap or latency thresholds in `assets/app.mjs`. Source fetches use a descriptive bot User-Agent, bounded retries and Retry-After for 429/5xx; PeeringDB has a strict five-request cap and defers to the next run on failure. Source failures never overwrite earlier data. No browser calls to PeeringDB or Overpass.

Tests cover target normalization, IPv4/IPv6 prefix membership, reserved addresses, simplification/rounding, projection/great circles, URL state, the real recorded MTR response, and relative local links. For a deployment-path smoke test, serve a parent directory with this site mounted as `internetradar/`, then curl its HTML, modules, CSS and datasets.

The workflow restores committed data if a refresh or test fails, and deploys that last good snapshot without persisting failed updates.

## Deployments

Preview: https://alfred-pennyworth-ai.github.io/internetradar/ (noindex, canonical to production, feedback enabled).
Production: https://alfred-pennyworth-ai.github.io/internetradar-prod/ (indexable, self-canonical, feedback disabled).

The workflow builds both outputs after refresh/persistence/tests. `DEPLOY_ENV` accepts `preview` (default) or `prod`; `FEEDBACK` accepts `1` or `0`, defaulting on for preview and off for prod. `SITE_URL` sets the build's public URL; `PROD_URL` sets the preview canonical destination (default production URL above). Use full URLs with a trailing slash. `GITHUB_SHA`, when present, supplies the build commit metadata.

Actions variables `vars.SITE_URL` and `vars.PROD_SITE_URL` override preview and production URLs. The source repository secret `PROD_DEPLOY_KEY` must hold a deploy key with write access to `alfred-pennyworth-ai/internetradar-prod`. After preview deploys, the workflow publishes production files to that repository's `site/` and installs `deploy/prod-pages.yml` as its Pages workflow, preserving its README. Monthly refreshes update both deployments.

CNAME is generated only for production with a custom domain host; preview and github.io builds have none. Configure production Pages and DNS separately when adopting a custom domain. Local assets and page links remain relative.

Every page loads the official PostHog web loader from `assets/analytics.js`, with autocapture and pageviews enabled and person profiles limited to identified users. Analytics blocking does not affect the map.
