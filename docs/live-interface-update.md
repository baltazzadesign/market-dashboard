# BALTA TOOL live interface — 2026-12-08

Baseline: production/GitHub `ffcb657a66ca72bb8a125dac889fe618511bf3cb`.
Implementation was developed in a clean worktree based on that production commit.

## Implemented surfaces

| Feature | Connection / behavior |
| --- | --- |
| Market Pulse heartbeat | Existing score/regime; stronger gold or slower blue pulse; only a current regular-session record within five minutes animates. |
| Investor flow particles | Existing foreign/institution/individual net flow, direction follows its sign, density follows magnitude with seven-particle cap. Missing, zero, fallback, stale and closed-session values do not animate. |
| BALTA AI radar and verification | Existing run log: fresh `EXECUTION_STARTED` rotates the radar; morning/close have distinct labels; completion shows a gold check. Loading data is explicitly separate from worker execution. Start records expire after ten minutes, with no invented heartbeat. |
| Weather snow/rain | Existing KMA adapter/cache/region selector retained. Global OFF and reduced motion disable the overlay, LOW uses mobile particle limits. No new weather requests. |
| Morning sunlight/night stars | Asia/Seoul clock; subtle morning light and sparse night highlights on HIGH. |
| Number rolling/update flash | Values animate only when their actual formatted value changes; first load, date/market changes and offscreen/hidden updates do not animate. |
| Latest chart wave | Existing latest point in intraday market/candle charts; current regular-session record required. Export excludes decorative rings. |
| Opening countdown | Existing KRX calendar, weekends and configured holidays; seconds only within one hour of opening and while visible. No API polling. No countdown beyond the maintained 2026 calendar. |
| Quote ticker | Existing dashboard quotes and their received timestamps. Hover/focus pauses; LOW/OFF offers manual horizontal scrolling. |
| Important signal gold border | Existing strong signal, freshness gate for glow, historical signal stays static and labelled. No signal thresholds changed. |
| Breadth bar transition | Existing up/flat/down percentages; width transition only when visible and motion is enabled. |
| Menu/page transition | Short entry animation after navigation, without remounting data hooks. |
| Logo shine | Occasional gold sweep on HIGH; stops offscreen. |
| Promotion badge | Compares the same member's previous observed rank with the current server-backed member/rank model. First observation and demotions do not celebrate. |
| Card hover light | Mouse-only HIGH, delegated listener, one scheduled frame, no React renders per pointer move. |
| Login startup | Marker written only after successful login; nonblocking branded welcome after member data arrives. |
| Ambient particles | 16 CSS particles on desktop HIGH, pointer-events none, omitted from print/export. |
| Session themes | Shared KRX calendar defines preopen/regular/after/closed, with subtle black/gold-preserving accents. |

## Controls and performance

Animation OFF/LOW/HIGH is available in Profile & settings, mobile All menu → My info, weather settings, and the daily analysis settings. Preferences use `balta.motion.v1`. Desktop defaults HIGH, mobile/coarse pointer is capped at LOW, `prefers-reduced-motion` overrides to OFF. Storage failures fall back safely.

One shared IntersectionObserver serves component activity. A second observer marks existing panels/logo and inserted animation surfaces for CSS suspension. Hidden-tab CSS animations pause; number animations cancel; ambient/weather layers unmount; the shared 30-second clock and countdown stop. Existing API hooks and weather caching continue to own data refresh. No new endpoint, collection job, worker, package dependency or database schema is introduced.

## Verification

- Next.js production build and standalone TypeScript check passed.
- New files pass ESLint.
- All 48 tests in the default suite passed, including Market Pulse, motion policy and the existing collector parser. The AI worker/research, weather, member rank and motion test command passed all 148 cases. Six motion cases are included in both runs.
- Separate terminal and futures suites cover 17 and 21 cases. The terminal test loader normalizes Windows paths so its isolated Pulse and news fixtures resolve consistently.
- Browser verification uses an isolated local fixture database and API responses; it never creates production accounts or modifies production data.
- Browser checks cover PC/mobile, control persistence, reduced motion, hidden/offscreen suspension, request counts, changing numbers, fresh/stale/closed records, chart points, strong signals, five AI states, rank increase, successful login, and countdown.
- Actual chart PNG download, print PDF creation, and the existing authenticated research PDF route's byte-preserving response are checked.

The default test harness includes the model dependencies imported by the current application. Research fixtures use member sessions and check both the 391-minute regular chart and the 661-minute extended chart.

The existing server-side auth, AI worker, collection logic, Supabase migrations, GitHub workflow schedules, PNG/PDF implementation and dependency lockfile remain byte-identical to the baseline. Weather-key metadata was confirmed (`KMA_API_KEY`, production, sensitive, added December 7 KST); its value was not retrieved or logged.

## Operational limits

AI animation reports the latest retrieved run record, not a continuous worker heartbeat; use the existing refresh button to retrieve newer completion records. The private audit journal is not exposed. No prospective 2027 opening is guessed without an updated annual exchange calendar. Hardware frame-rate measurements on physical iOS/Android devices are not part of the desktop browser checks.
