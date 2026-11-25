#!/usr/bin/env python3
"""Pack one cached race (see fetch_race.py) into the app's columnar race file.

Layout, little-endian, every section 4-byte aligned:
  0   4 bytes   magic "VRP1"
  4   uint32    JSON header length in bytes
  8   JSON      ReplayDataset whose drivers carry {offset, count} instead of rows
  ..  columns   offsets are relative to the first aligned byte after the header
Route:      int32 time ms[count], uint16 phase[count] (phase * 65536)
Telemetry:  int32 time ms[count], uint16 speed[count] (65535 null), uint16 rpm[count] (65535 null),
            uint8 throttle[count] (255 null), uint8 packed[count] (gear | brake<<4; gear 15 / brake 2 null)

GPS is projected onto the illustrative centreline exactly as prepare_playback.py does, using its
registration. Nothing is resampled, smoothed or filled. Run:
  python3 mobile/pipeline/scripts/build_race.py --session 9496 --start 2024-04-07T05:03:00Z --end 2024-04-07T07:00:00Z
"""
from pathlib import Path
import argparse, collections, datetime, hashlib, json, struct
import numpy as np

PIPELINE = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument('--session', type=int, required=True)
parser.add_argument('--start', required=True)
parser.add_argument('--end', required=True)
parser.add_argument('--output', type=Path, default=PIPELINE.parent / 'assets/replay/race.bin')
args = parser.parse_args()
RAW = PIPELINE / 'cache' / str(args.session)
PADDING = 2          # seconds of samples kept outside the window
EVENT_PADDING = 30
PARKED_TAIL = 10     # a car leaves the scene this long after its last recorded movement
MOVING_KMH = 20

def when(value): return datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
ORIGIN = when(args.start)
DURATION = (when(args.end) - ORIGIN).total_seconds()
def seconds(value): return round((when(value) - ORIGIN).total_seconds(), 6)
def load(name): return json.loads((RAW / name).read_text())
manifest = load('manifest.json')
track = json.loads((PIPELINE.parent / 'assets/replay/track.json').read_text())
calibration = json.loads((PIPELINE / 'data/calibration.json').read_text())

def chunks(prefix):
    grouped = collections.defaultdict(dict)  # keyed by time: chunk edges may repeat a row
    for path in sorted(RAW.glob(f'{prefix}-*.json')):
        for row in json.loads(path.read_text()):
            t = seconds(row['date'])
            if -PADDING <= t <= DURATION + PADDING: grouped[row['driver_number']][t] = row
    return {n: sorted(rows.items()) for n, rows in grouped.items()}

# --- registration: identical to prepare_playback.py, with its saved transform ---
Q3 = np.array(track['points']); Q = np.stack((Q3[:, 0], -Q3[:, 2]), axis=1)
M = np.array(calibration['matrix']); B = np.array(calibration['translation'])
LENGTHS = np.array(track['lengths']); TOTAL = track['length']
def project(samples):
    rows, previous, last = [], None, None
    for t, row in samples:
        point = np.array([row['x'], row['y']], dtype=float) @ M + B
        dist = ((Q - point) ** 2).sum(axis=1)
        if previous is None: index = int(dist.argmin())
        else:  # the figure-eight crossing is resolved by continuity
            near = np.argpartition(dist, 16)[:16]
            expected = max(.01, t - last) * 4.5
            diff = (LENGTHS[near] - previous + TOTAL / 2) % TOTAL - TOTAL / 2
            index = int(near[(dist[near] + np.maximum(0, np.abs(diff) - expected - 1.2) ** 2 * 3).argmin()])
        best = None
        for edge in ((index - 1) % len(Q), index):
            a = Q[edge]; v = Q[(edge + 1) % len(Q)] - a
            f = float(np.clip(np.dot(point - a, v) / max(1e-12, np.dot(v, v)), 0, 1))
            found = (float(np.linalg.norm(point - (a + v * f))), float(LENGTHS[edge] + f * (LENGTHS[edge + 1] - LENGTHS[edge])))
            if best is None or found < best: best = found
        previous, last = best[1], t
        rows.append((t, best[1] / TOTAL, best[0]))
    return rows

def coverage(times, samples=True):
    inside = [t for t in times if 0 <= t <= DURATION]
    out = {'count': len(times), 'inWindowCount': len(inside), 'first': times[0] if times else None, 'last': times[-1] if times else None}
    if samples and times:
        gaps = [b - a for a, b in zip(times, times[1:])]
        out.update(maxSampleGapSeconds=round(max(gaps), 3) if gaps else None, gapsOver2Seconds=sum(g > 2 for g in gaps))
    return out
def as_of(rows, pad=0):
    rows = sorted(rows, key=lambda r: r[0]); seed = [r for r in rows if r[0] <= 0]
    return seed[-1:] + [r for r in rows if 0 < r[0] <= DURATION + pad]

location, telemetry = chunks('location'), chunks('car_data')
laps, stints, position, intervals, pit = (load(f'{n}.json') for n in ('laps', 'stints', 'position', 'intervals', 'pit'))
control = load('race_control.json')
sections, cursor = [], 0
def section(*columns):
    """Append columns, 4-byte aligned; returns the section's offset."""
    global cursor
    offset = cursor
    blob = b''.join(c.tobytes() for c in columns); blob += b'\0' * (-len(blob) % 4)
    sections.append(blob); cursor += len(blob)
    return offset
def nullable(values, empty, kind): return np.array([empty if v is None else max(0, min(int(v), empty - 1)) for v in values], dtype=kind)
def milliseconds(times): return np.round(np.array(times) * 1000).astype('<i4')

drivers, errors, speeds = [], [], {}
for info in sorted(load('drivers.json'), key=lambda d: d['driver_number']):
    n = info['driver_number']
    cells = [(t, r) for t, r in telemetry.get(n, [])]
    times = [t for t, _ in cells]
    speeds[n] = (np.array(times), np.array([r['speed'] or 0 for _, r in cells]))
    moving = [t for t, r in cells if (r['speed'] or 0) >= MOVING_KMH]
    available = bool(moving and location.get(n))
    rows = project(location[n]) if available else []
    errors += [r[2] for r in rows]
    if moving:
        cutoff = moving[-1] + PARKED_TAIL
        rows = [r for r in rows if r[0] <= cutoff]
        cells = [c for c in cells if c[0] <= cutoff]; times = [t for t, _ in cells]
    parked = bool(moving) and moving[-1] + PARKED_TAIL < DURATION
    route_times = [r[0] for r in rows]
    route = {'offset': section(milliseconds(route_times), (np.floor(np.array([r[1] for r in rows]) % 1 * 65536)).astype('<u2')), 'count': len(rows)} if rows else {'offset': 0, 'count': 0}
    gear = nullable([r['n_gear'] for _, r in cells], 15, '<u1')
    brake = np.array([2 if r['brake'] is None else int(r['brake'] > 0) for _, r in cells], dtype='<u1')
    channels = {'offset': section(milliseconds(times), nullable([r['speed'] for _, r in cells], 65535, '<u2'),
        nullable([r['rpm'] for _, r in cells], 65535, '<u2'), nullable([r['throttle'] for _, r in cells], 255, '<u1'), gear | brake << 4), 'count': len(cells)}
    ranks = as_of([[seconds(r['date']), r['position']] for r in position if r['driver_number'] == n and r['position'] is not None])
    gaps = as_of([[seconds(r['date']), r['gap_to_leader'], r['interval']] for r in intervals if r['driver_number'] == n], EVENT_PADDING)
    # OpenF1 stamps a stop when the car leaves the lane.
    stops = sorted([round(seconds(r['date']) - (r['lane_duration'] or r['pit_duration'] or 0), 3), seconds(r['date'])] for r in pit if r['driver_number'] == n)
    entry = {
        'number': n, 'code': info['name_acronym'], 'name': info['full_name'], 'team': info['team_name'],
        'color': f"#{info['team_colour']}" if info['team_colour'] else None,
        'available': available, 'motionStatus': 'moving' if available else 'stationary_or_stale',
        'unavailableReason': None if available else 'No recorded movement in this window.',
        'telemetry': channels, 'route': route, 'positions': ranks, 'intervals': gaps, 'pits': stops,
        'laps': [{'start': seconds(r['date_start']) if r['date_start'] else None, 'number': r['lap_number'], 'duration': r['lap_duration']} for r in laps if r['driver_number'] == n],
        'stints': [{'number': r['stint_number'], 'lapStart': r['lap_start'], 'lapEnd': r['lap_end'], 'compound': r['compound'], 'tyreAgeAtStart': r['tyre_age_at_start']} for r in stints if r['driver_number'] == n],
        'coverage': {'location': coverage([t for t, _ in location.get(n, [])]), 'telemetry': coverage(times), 'route': coverage(route_times),
                     'positions': {**coverage([r[0] for r in ranks], False), 'historySeeded': bool(ranks and ranks[0][0] <= 0)}, 'intervals': coverage([r[0] for r in gaps], False)},
    }
    if available: entry['routeRepresentation'] = 'Recorded approximate GPS, registered and projected onto illustrative track centreline; no lateral lane accuracy.'
    if parked: entry['parkedAfter'] = round(moving[-1], 3)
    drivers.append(entry)
    print(entry['code'], len(rows), 'route,', len(cells), 'telemetry', f"parked {entry['parkedAfter']:.0f}s" if parked else '')

# --- recorded session events: race control plus the moment the stationary field moves off ---
events, suspensions, stopped_at = [], [], None
for row in sorted(control, key=lambda r: r['date']):
    t, flag, message = seconds(row['date']), row['flag'], row['message']
    if not 0 <= t <= DURATION: continue
    if flag == 'RED': events.append([t, 'flag', 'Red flag', 'Race control']); stopped_at = t
    elif flag == 'DOUBLE YELLOW': events.append([t, 'flag', 'Double yellow', message.replace('DOUBLE YELLOW IN ', '').capitalize()])
    elif flag == 'CHEQUERED': events.append([t, 'flag', 'Chequered flag', 'Race control'])
    elif 'SAFETY CAR DEPLOYED' in message: events.append([t, 'flag', 'Virtual safety car' if 'VIRTUAL' in message else 'Safety car', 'Race control'])
grid = np.arange(0, DURATION, .5)
field = np.zeros(len(grid), dtype=int)
for times, speed in speeds.values():
    if len(times): field += speed[np.clip(np.searchsorted(times, grid, 'right') - 1, 0, None)] >= MOVING_KMH
for i in range(len(grid) - 10):
    if field[i] == 0 and field[i + 1] > 0 and field[i:i + 11].max() >= 10:
        t = float(grid[i]); restart = stopped_at is not None and t > stopped_at
        events.append([t, 'start', 'Standing restart' if restart else 'Race start', 'Field moves off'])
        if restart: suspensions.append([stopped_at, t]); stopped_at = None
if stopped_at is not None: suspensions.append([stopped_at, DURATION])
events.sort()

ready = [d['number'] for d in drivers if d['available']]
header = {
    'schemaVersion': 1, 'session': load('sessions.json')[0],
    'window': {'start': args.start, 'end': args.end, 'duration': DURATION, 'samplePaddingSeconds': PADDING, 'eventPaddingSeconds': EVENT_PADDING,
               'positionSeed': 'Last recorded rank event at or before t=0, followed only by events inside the window.'},
    'drivers': drivers, 'events': [{'time': t, 'kind': kind, 'title': title, 'detail': detail} for t, kind, title, detail in events], 'suspensions': suspensions,
    'summary': {'driverCount': len(drivers), 'availableDrivers': ready, 'unavailableDrivers': [d['number'] for d in drivers if not d['available']],
                'rawCounts': {'laps': len(laps), 'stints': len(stints), 'positionHistory': len(position), 'intervals': len(intervals), 'race_control': len(control), 'pit': len(pit),
                              'location': sum(map(len, location.values())), 'car_data': sum(map(len, telemetry.values()))},
                'sampleCounts': {k: sum((d[k]['count'] if isinstance(d[k], dict) else len(d[k])) for d in drivers) for k in ('route', 'telemetry', 'positions', 'intervals', 'laps', 'stints')}},
    'provenance': {'provider': 'OpenF1', 'usage': 'Personal/noncommercial local prototype only; commercial redistribution not cleared.',
                   'builtBy': 'pipeline/scripts/build_race.py', 'sources': {name: {'url': entry['url'], 'fetchedAt': entry['fetchedAt'], 'rows': entry['rows']} for name, entry in sorted(manifest.items())}},
    'calibration': {**{k: calibration[k] for k in ('method', 'matrix', 'translation', 'limitations')},
                    'projectionMedianModelUnits': float(np.median(errors)), 'projectionP95ModelUnits': float(np.percentile(errors, 95))},
}
text = json.dumps(header, separators=(',', ':'), ensure_ascii=False).encode()
out = b'VRP1' + struct.pack('<I', len(text)) + text
out += b'\0' * (-len(out) % 4) + b''.join(sections)
args.output.parent.mkdir(parents=True, exist_ok=True); args.output.write_bytes(out)
print(json.dumps({'bytes': len(out), 'header': len(text), 'sha256': hashlib.sha256(out).hexdigest(), 'events': events, 'suspensions': suspensions, 'projection': [header['calibration']['projectionMedianModelUnits'], header['calibration']['projectionP95ModelUnits']], 'samples': header['summary']['sampleCounts']}, indent=1))
