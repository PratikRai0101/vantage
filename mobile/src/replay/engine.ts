import type { CameraMode, Driver, ReplayDataset, ReplayState, RoutePosition } from './models';
import { routeAt, snapshotDriver, standings as sampleStandings } from './sampling';
import { battlePartner, closestBattle, type Battle } from './battles';
import { deriveMoments, LEAD_IN_SECONDS, type Moment } from './moments';

/**
 * React display-clock cadence in accepted frame time. The native scene never uses this.
 * Readouts show whole seconds; see docs/architecture.md for the measured React commit cost.
 */
export const CLOCK_PUBLISH_SECONDS = 1;
/** While playing, "previous" soon after a mark goes to the one before it, not back to the same mark. */
const PREVIOUS_GRACE_SECONDS = 3;

/**
 * Caller owns the animation loop. No timers, React, native imports or foreground auto-resume.
 *
 * Two notification channels, one clock:
 * - `subscribe`/`getSnapshot` carry structural state (playing, camera, selection, speed,
 *   and the cursor as of that structural change). Screens re-render only when the user acts.
 * - `subscribeClock`/`getClock` carry the display cursor for small live readouts.
 *   Re-rendering a whole screen from the playback cursor stalls the single JS thread and
 *   drops render frames; the native renderer reads `getTime()` every frame regardless.
 */
export class ReplayEngine {
  readonly data: ReplayDataset;
  readonly moments: readonly Moment[];
  private state: ReplayState;
  private time = 0;
  private clockTime = 0;
  private sinceClock = 0;
  private readonly listeners = new Set<() => void>();
  private readonly clockListeners = new Set<() => void>();

  constructor(data: ReplayDataset) {
    this.data = data;
    this.moments = deriveMoments(data);
    const eligible = data.drivers.filter(d => d.available);
    if (eligible.length < 2) throw new TypeError('Replay requires two eligible drivers for distinct comparison');
    // Open on the closest recorded fight rather than a fixed driver.
    const battle = closestBattle(data, 0);
    const selected = battle?.chaser ?? eligible[0];
    const compare = battle?.ahead ?? eligible.find(d => d.number !== selected.number)!;
    this.state = Object.freeze({ time: 0, playing: false, speed: 1, selected: selected.number, compare: compare.number, camera: 'overview', rival: null });
  }
  // Bound callbacks can be passed directly to useSyncExternalStore.
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener); return () => { this.listeners.delete(listener); };
  };
  subscribeClock = (listener: () => void): (() => void) => {
    this.clockListeners.add(listener); return () => { this.clockListeners.delete(listener); };
  };
  getSnapshot = (): ReplayState => this.state;
  getTime = (): number => this.time;
  // Stable between notifications so React's tearing check cannot loop on an advancing clock.
  getClock = (): number => this.clockTime;

  private notifyClock(): void {
    this.sinceClock = 0;
    this.clockTime = this.time;
    for (const listener of [...this.clockListeners]) listener();
  }

  private publish(patch: Partial<ReplayState> = {}): void {
    const next = { ...this.state, ...patch, time: this.time };
    if ((Object.keys(next) as (keyof ReplayState)[]).every(k => next[k] === this.state[k])) return;
    this.state = Object.freeze(next);
    for (const listener of [...this.listeners]) listener();
    this.notifyClock();
  }
  playPause(): void {
    if (this.state.playing) { this.pause(); return; }
    // An explicit Play can restart; reaching the end never loops automatically.
    if (this.time >= this.data.window.duration) this.time = 0;
    this.publish({ playing: true });
  }
  pause(): void { this.publish({ playing: false }); }
  seek(t: number): void {
    if (!Number.isFinite(t)) return;
    this.time = Math.min(this.data.window.duration, Math.max(0, t));
    this.publish({ playing: false });
  }
  /** A transport step. Unlike scrubbing, it leaves a playing replay playing. */
  skipTo(t: number): void {
    if (!Number.isFinite(t)) return;
    this.time = Math.min(this.data.window.duration, Math.max(0, t));
    this.publish();
  }
  /** One publish: a moment is a cursor, a pair and the camera that shows it. */
  jumpTo(moment: Moment, keepPlaying = false): void {
    if (!this.eligible(moment.selected) || !this.eligible(moment.compare) || moment.selected === moment.compare) return;
    this.time = Math.min(this.data.window.duration, Math.max(0, moment.seek));
    this.publish({ playing: keepPlaying && this.state.playing, selected: moment.selected, compare: moment.compare, camera: moment.camera, rival: moment.camera === 'battle' ? moment.compare : null });
  }
  /** Frame a pair that is fighting now. Unlike a seek, this leaves the clock running. */
  focusBattle(battle: Battle): void {
    if (!this.eligible(battle.chaser.number) || !this.eligible(battle.ahead.number)) return;
    this.publish({ selected: battle.chaser.number, compare: battle.ahead.number, camera: 'battle', rival: battle.ahead.number });
  }
  private before(time: number): number { return time - (this.state.playing ? PREVIOUS_GRACE_SECONDS : .05); }
  nextMoment(time = this.time): Moment | undefined { return this.moments.find(moment => moment.seek > time + .05); }
  previousMoment(time = this.time): Moment | undefined { return this.moments.findLast(moment => moment.seek < this.before(time)); }
  /** Recorded lap starts of the selected driver. Lap numbers are not chronological around a red flag, so compare times. */
  nextLap(time = this.time, selected = this.state.selected): number | undefined {
    const starts = this.lapStarts(selected).filter(start => start > time + .05);
    return starts.length ? Math.min(...starts) : undefined;
  }
  previousLap(time = this.time, selected = this.state.selected): number | undefined {
    const starts = this.lapStarts(selected).filter(start => start < this.before(time));
    return starts.length ? Math.max(...starts) : undefined;
  }
  private lapStarts(selected: number): number[] {
    const driver = this.data.drivers.find(d => d.number === selected);
    // Timing can record another lap start for a car that has already parked.
    const last = Math.min(this.data.window.duration, driver?.parkedAfter ?? Infinity);
    return driver?.laps.flatMap(lap => lap.start !== null && lap.start >= 0 && lap.start <= last ? lap.start : []) ?? [];
  }
  /** Where a red-flag stoppage can be skipped to: just before its recorded restart. */
  restartAfter(time = this.time): number | undefined {
    const end = this.data.suspensions?.find(([start, stop]) => time >= start && time < stop - LEAD_IN_SECONDS)?.[1];
    // A stoppage that runs to the end of the recording has no restart to show.
    return end === undefined || end >= this.data.window.duration ? undefined : end - LEAD_IN_SECONDS;
  }
  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed <= 0) return;
    this.publish({ speed });
  }
  private eligible(number: number): boolean { return this.data.drivers.some(d => d.number === number && d.available); }
  selectDriver(number: number): void {
    if (!this.eligible(number) || number === this.state.selected) return;
    const compare = this.state.compare === number
      ? this.data.drivers.find(d => d.available && d.number !== number)!.number : this.state.compare;
    this.publish({ selected: number, compare, rival: null });
  }
  setCompare(number: number): void {
    if (number !== this.state.selected && this.eligible(number)) this.publish({ compare: number, rival: null });
  }
  setCamera(camera: CameraMode): void {
    if (camera === 'overview' || camera === 'follow' || camera === 'battle') this.publish({ camera, rival: null });
  }
  step(deltaSeconds: number): void {
    if (!this.state.playing || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const delta = Math.min(.25, deltaSeconds);
    this.time = Math.min(this.data.window.duration, this.time + delta * this.state.speed);
    this.sinceClock += delta;
    if (this.time >= this.data.window.duration) this.publish({ playing: false });
    else if (this.sinceClock + 1e-10 >= CLOCK_PUBLISH_SECONDS) this.notifyClock();
  }
  driverSnapshot(number: number, time = this.time) { return snapshotDriver(this.data, number, time); }
  /** What the renderer needs every frame, without sampling telemetry, laps and ranks. */
  route(number: number, time = this.time): RoutePosition | null {
    const driver = this.data.drivers.find(d => d.number === number);
    return driver?.available ? routeAt(driver.route, time) : null;
  }
  standings(time = this.time) { return sampleStandings(this.data, time); }
  // React/compiler callers must pass selection explicitly: engine identity and
  // paused time alone do not capture a mutable selected-driver dependency.
  /** The rival of an opened moment while it is still running, otherwise the closest recorded neighbour. */
  battlePartner(time = this.time, selected = this.state.selected, rival = selected === this.state.selected ? this.state.rival : null): Driver | undefined {
    const held = rival === null || rival === selected ? undefined : this.data.drivers.find(d => d.number === rival && d.available);
    if (held && time <= (held.parkedAfter ?? Infinity)) return held;
    return battlePartner(this.data, selected, time);
  }
  closestBattle(time = this.time): Battle | null { return closestBattle(this.data, time); }
}
