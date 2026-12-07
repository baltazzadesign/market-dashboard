# KMA weather overlay

The common header now shows a small weather status and opens Weather Settings. The same settings are available under Profile and Settings. Effects can be disabled and the selected region is saved only in this browser.

## Data and privacy

- Official KMA API Hub `VilageFcstInfoService_2.0/getUltraSrtNcst`, not forecasts or scraped portal weather. `KMA_API_KEY` is read only by `lib/weather-server.ts`. No environment configuration is changed.
- The API Hub authKey is URL-encoded exactly once by the server. Native HTTPS keeps the credential-bearing URL out of Next fetch traces/cache. Upstream errors and bodies are never logged or returned.
- PTY 0 = none; 1/4/5 = rain; 2/6 = sleet; 3/7 = snow. Temperature never determines precipitation type. RN1 is the previous hour's precipitation amount, not snowfall depth or instantaneous intensity. It scales the subtle visual density (light <3 mm, moderate <15 mm, heavy >=15 mm); missing RN1 uses light density.
- Official guide: hourly base times, available after :10 KST and revised every ten minutes. One previous-hour fallback is permitted only for missing observations and only while younger than 80 minutes. Missing, invalid, expired and failed data disable effects.
- Approximate Korean Vercel latitude/longitude headers select the nearest of 29 representative cities, within 90 km. No browser geolocation request, raw IP logging, coordinate storage, or third-party reverse geocoding. Automatic results are marked `인근`; absent/foreign/unreliable headers require manual selection. These are city-centre grid observations, not exact weather at the visitor's address.
- Official Lambert Conformal grid conversion is applied to city coordinates. Seoul 60/127; Busan 98/76; Jeju city hall 53/38 (not the provincial government coordinate).

## Cache and quota

The route response is private/no-store to prevent visitor location leakage. Next Data Cache shares parsed results by allowlisted city and ten-minute time bucket, with 600-second revalidation. Temporary failures are shared for 60 seconds, then one recovery attempt is shared for the rest of the bucket. A missing key waits for the next bucket. Concurrent requests are collapsed in an instance. A new bucket blocks on a new result rather than serving an old successful bucket via stale-while-revalidate. Both server and browser check observation/fetch expiry. The client polls only while visible, at observation expiry or after the server’s Retry-After delay, and cancels region changes/unmounts. The route is pinned to icn1.

29 continuously used cities produce approximately 4,176 upstream requests/day before bounded fallbacks (normally much fewer: no active visitors means no calls). The applicable quota depends on the API Hub account and service approval. Distributed cold misses can duplicate requests: this is quota reduction, not a globally atomic hard cap. No cron, database, or paid service was added. A changed key requires a new deployment and may take one cache bucket to take effect.

## Rendering and integration

Only four lines were added to the existing TerminalHeader. The server module, route, shared model, client component, CSS and tests are new. KIS, Supabase, authentication, cron, BALTA AI and existing capture code are unchanged. The canvas is a document.body portal outside chart/capture roots, aria-hidden and pointer-events:none. Maximum 60 desktop / 24 mobile particles, 30fps and DPR <=1.5. Visibility, reduced-motion, expiry and print events stop/clear rendering; all listeners and animation frames are cleaned up.

## Validation

- `node --test tests/weather.test.cjs`: 14 passed (all PTY states, KST rollover, grid, approximate location, missing key, encoding, errors, malformed/missing data, fallback, freshness, cache/concurrency, route behavior).
- New production files: ESLint clean. Existing TerminalHeader has three pre-existing set-state-in-effect findings; these lines are untouched.
- `npm run build`: passed, including full TypeScript build and API route generation. Existing middleware deprecation notice remains.
- Local production-server browser smoke: actual compiled API/Next Data Cache; all weather/error/expiry states; 320/390/768/1440 layouts; menu clicks, scroll, region/toggle persistence, reduced-motion, tab visibility, actual chart PNG download; no page errors. Uses fictional local weather/member/market fixtures, never production credentials.
- Static browser bundle inspection: no KMA_API_KEY, authKey or upstream API URL.
- Existing `npm test` fails because its unchanged transpilation list omits dependencies such as breadth-score/member-store. Direct execution of five existing suites: 39/41 pass; failures are the harness-only __test export and old research overlay expectation 391 vs 661. Related production/test files are identical to baseline dea3b3f.

## Official references checked 2026-12-07

- https://www.data.go.kr/data/15084084/openapi.do
- https://apihub.kma.go.kr/apiList.do?seqApi=10
- https://apihub.kma.go.kr/getAttachFile.do?fileName=단기예보조회서비스_API활용가이드_260623.docx (codes, missing values, :10 publication, grid constants)
- https://vercel.com/docs/headers/request-headers
- Next 16.2.4 bundled route-handlers, server/client components and unstable_cache documentation. The existing project does not enable Cache Components; its global configuration was preserved.
