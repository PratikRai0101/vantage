# Offline replay core

Pure TypeScript: no React/React Native imports, network requests or animation timers.
`mobile/assets/replay/{playback,track}.json` are the canonical prepared fixtures. The cached source data and offline rebuild scripts live in `mobile/pipeline/`; see [`../../pipeline/README.md`](../../pipeline/README.md) or [`../../pipeline/data/SOURCES.md`](../../pipeline/data/SOURCES.md) for rights, provenance and reconstruction limitations. The fixtures' historical metadata remains unchanged.

## Loading and clock ownership

Import fixture JSON in the UI/provider, then call `parseReplayDataset(json)` and `parseTrackData(json)` once. Parsers validate and deeply freeze the original object without stripping provenance. Invalid data throws `TypeError` with a field path.

Create one `new ReplayEngine(data)`. The parent provider owns requestAnimationFrame, calls `step(deltaSeconds)`, and calls `pause()` when backgrounding. The renderer reads `getTime()`; it must not advance its own clock. `getSnapshot`/`subscribe` are bound callbacks for `useSyncExternalStore` and carry structural state only: playing, camera, selection, speed and the cursor as of that deliberate change. `getClock`/`subscribeClock` are a second channel for the 1Hz display cursor (measured: a 10Hz React text update cost 32-39ms of commit latency per tick and dropped the native callback loop below 60fps on the Note20). Playback ticks notify the clock channel at most every second of accepted frame time and never re-render screens subscribed to structural state; controls and end publish both channels immediately. Frame deltas cap at .25s and reaching the end pauses. Explicit Play at the end restarts from zero; there is no automatic loop or resume.

Initial state: paused at 0, speed 1, selected 4, compare 1, overview camera. Selection/comparison reject unknown/unavailable drivers and stay distinct. Selection/camera/speed never change the cursor or pause playback. Seek clamps to the window and pauses; `skipTo` clamps but leaves playback as it was, and `jumpTo(moment, true)` does the same for the moment buttons. Non-finite inputs, non-positive speeds and negative frame deltas are ignored.

## Public exports

- Types: `ReplayDataset`, `TrackData`, `ReplayState`, `Driver`, `DriverSnapshot`, `CameraMode`, `RoutePosition`, sample/event/lap/stint/coverage types.
- Parsing: `parseReplayDataset(unknown)`, `parseTrackData(unknown)`.
- Sampling: `asOf(rows,time)`, `routeAt(rows,time,maxGap=3)`, `lapAt(driver,time)`, `lastCompletedLap(driver,time)`, `snapshot(driver,time)`, `snapshotDriver(data,number,time)`, `standings(data,time)`.
- Presentation: `formatTime(seconds)`, `formatClock(seconds)` (whole seconds for the transport), `formatGap(intervalEvent,position)`.
- Whole race: `parseRaceFile(ArrayBuffer)` reads `race.bin` (VRP1) into the same `ReplayDataset`; rows are typed-array `Series` read with `at(i)`.
- Laps: `startLinePhase(data)`, `lapTrace(driver, lap, line)`, `distanceAt(trace, time)`, `timeAtDistance(trace, share)` line laps up by fraction of lap travelled; `null` where the route has gaps over 3s.
- Tyres and stops: `snapshot().tyreLaps` (looked up by `lapReached`, because timing stamps an old lap at the red-flag restart) and `pitStops(data, driver, time)`, which is `null` without pit data and leaves out the red-flag wait.
- Story: `raceStory(data)` samples recorded positions at the end of every race lap, or returns `null` for a clip; `lapsAt`, `timeAtLaps`, `positionOn` and `nearestLine` convert between the chart and the replay.
- Moments: recorded starts, flags, pit-aware position changes and running battles (`engine.moments`, `closestBattle`).
- Engine: `subscribe`, `getSnapshot`, `getTime`, `playPause`, `pause`, `seek`, `skipTo`, `jumpTo`, `nextMoment`, `previousMoment`, `nextLap`, `previousLap`, `restartAfter`, `setSpeed`, `selectDriver`, `setCompare`, `setCamera`, `step`, `driverSnapshot`, `standings`, `battlePartner`.

`snapshotDriver`/`driverSnapshot` return `undefined` for unknown numbers (unavailable historical drivers still return a snapshot). `asOf`, `routeAt`, `lapAt`, `lastCompletedLap` return `null` when absent. `battlePartner` returns `Driver | undefined`. Engine query methods default to the current per-frame cursor, not the throttled React cursor; optional explicit times are supported. `battlePartner(time, selectedNumber)` also accepts an explicit selection. React/compiler callers must pass every dependency (time, `state.selected`, `state.rival`): changing only the selected driver at a paused cursor must not reuse an old partner query. `state.rival` is the car a moment or the closest-pair chip was opened for; Battle holds it through the rank change until the viewer picks another driver, comparison or camera, or that car parks.

Route phase alone interpolates, across the shortest wrap and never across >3s sample gaps. No lateral lane accuracy is claimed; model elevation is illustrative. Telemetry holds the last source sample at/before the cursor, with values hidden after 2s or outside source ranges. Brake is binary. Ranks and gaps hold recorded events indefinitely without geometry inference or extrapolation. All 20 historical ranks remain present, but only 17 drivers may be selected/animated. `lastCompletedLap` gates the last-lap readout; `lapAt` includes whole-session metadata, not proof of completion.

Run from `mobile/`: `npx tsx --test tests/replay.test.ts`.
