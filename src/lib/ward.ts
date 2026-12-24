export interface WardMatch {
  ward: string;
  wardCode: string;
  name: string;
}

const PILOT_WARDS = [
  { wardCode: 'Ward 151', name: 'Koramangala', lat: 12.9352, lon: 77.6245 },
  { wardCode: 'Ward 174', name: 'HSR Layout',  lat: 12.9116, lon: 77.6389 },
  { wardCode: 'Ward 176', name: 'BTM Layout',  lat: 12.9166, lon: 77.6101 },
];

export function resolveWard(lat: number, lon: number): WardMatch {
  // Check if coordinates are roughly within South Bengaluru pilot zone
  const inBengaluru = lat >= 12.85 && lat <= 13.05 && lon >= 77.50 && lon <= 77.72;
  if (!inBengaluru) {
    return { ward: 'Outside pilot area', wardCode: 'OUTSIDE', name: 'Outside pilot area' };
  }

  // Find the nearest of the 3 pilot wards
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
