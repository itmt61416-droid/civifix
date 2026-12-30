export interface WardMatch {
  ward: string;
  wardCode: string;
  name: string;
}

export interface PilotWard {
  wardCode: string;
  name: string;
  label: string;
  lat: number;
  lon: number;
}

export const PILOT_WARDS: PilotWard[] = [
  {
    wardCode: 'Ward 151',
    name: 'Koramangala',
    label: 'Ward 151 · Koramangala',
    lat: 12.9352,
    lon: 77.6245,
  },
  {
    wardCode: 'Ward 174',
    name: 'HSR Layout',
    label: 'Ward 174 · HSR Layout',
    lat: 12.9116,
    lon: 77.6389,
  },
  {
    wardCode: 'Ward 176',
    name: 'BTM Layout',
    label: 'Ward 176 · BTM Layout',
    lat: 12.9166,
    lon: 77.6101,
  },
];

export const DEFAULT_MAP_CENTER: [number, number] = [12.9225, 77.6245];

export function getWardCenter(wardLabel: string): [number, number] {
  const match = PILOT_WARDS.find(
    (w) => w.label === wardLabel || w.wardCode === wardLabel
  );
  return match ? [match.lat, match.lon] : DEFAULT_MAP_CENTER;
}

export function resolveWard(lat: number, lon: number): WardMatch {
  const inBengaluru =
    lat >= 12.85 && lat <= 13.05 && lon >= 77.5 && lon <= 77.72;

  if (!inBengaluru) {
    return {
      ward: 'Outside pilot area',
      wardCode: 'OUTSIDE',
      name: 'Outside pilot area',
    };
  }

  let closest = PILOT_WARDS[0];
  let minDist = Infinity;

  for (const w of PILOT_WARDS) {
    const d = Math.hypot(lat - w.lat, lon - w.lon);
    if (d < minDist) {
      minDist = d;
      closest = w;
    }
  }

  return {
    ward: `${closest.wardCode} · ${closest.name}`,
    wardCode: closest.wardCode,
    name: closest.name,
  };
}
