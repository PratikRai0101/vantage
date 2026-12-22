import { suspended } from './battles';
import type { Driver, ReplayDataset, TimeSpan } from './models';

/**
 * Pit-lane visits finished by `time`. The field waiting in the pit lane under a red flag
 * is not a stop. Null when the recording has no pit data, which is not the same as none.
 */
export function pitStops(data: ReplayDataset, driver: Driver, time: number): TimeSpan[] | null {
  return driver.pits?.filter(([start, end]) => end <= time && !suspended(data, start)) ?? null;
}
