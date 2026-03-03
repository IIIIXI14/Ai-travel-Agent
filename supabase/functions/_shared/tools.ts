export async function routeBetween(start: { lat: number; lon: number }, end: { lat: number; lon: number }) {
  const url = `https://router.project-osrm.org/route/v1/driving/${start.lon},${start.lat};${end.lon},${end.lat}?overview=false`;
  const response = await fetch(url);
  const data = await response.json();
  const route = data.routes?.[0];
  if (!route) {
    return { distance_meters: 0, duration_seconds: 0 };
  }

  return {
    distance_meters: route.distance,
    duration_seconds: route.duration
  };
}
