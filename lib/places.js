// Indian cities used by the Lab and the outbreak map. Populations are
// approximate urban-agglomeration figures, rounded; coordinates are city centres.
export const CITIES = [
  { id: 'delhi',         name: 'Delhi',         lat: 28.704, lon: 77.102, pop: 32_000_000 },
  { id: 'mumbai',        name: 'Mumbai',        lat: 19.076, lon: 72.878, pop: 20_700_000 },
  { id: 'kolkata',       name: 'Kolkata',       lat: 22.573, lon: 88.364, pop: 15_300_000 },
  { id: 'bengaluru',     name: 'Bengaluru',     lat: 12.972, lon: 77.595, pop: 13_600_000 },
  { id: 'chennai',       name: 'Chennai',       lat: 13.083, lon: 80.271, pop: 11_500_000 },
  { id: 'hyderabad',     name: 'Hyderabad',     lat: 17.385, lon: 78.487, pop: 10_500_000 },
  { id: 'ahmedabad',     name: 'Ahmedabad',     lat: 23.023, lon: 72.571, pop: 8_600_000 },
  { id: 'surat',         name: 'Surat',         lat: 21.170, lon: 72.831, pop: 7_800_000 },
  { id: 'pune',          name: 'Pune',          lat: 18.520, lon: 73.857, pop: 7_200_000 },
  { id: 'jaipur',        name: 'Jaipur',        lat: 26.912, lon: 75.787, pop: 4_100_000 },
  { id: 'lucknow',       name: 'Lucknow',       lat: 26.847, lon: 80.946, pop: 3_900_000 },
  { id: 'indore',        name: 'Indore',        lat: 22.720, lon: 75.858, pop: 3_300_000 },
  { id: 'nagpur',        name: 'Nagpur',        lat: 21.146, lon: 79.088, pop: 2_900_000 },
  { id: 'patna',         name: 'Patna',         lat: 25.594, lon: 85.138, pop: 2_500_000 },
  { id: 'bhopal',        name: 'Bhopal',        lat: 23.260, lon: 77.413, pop: 2_400_000 },
  { id: 'visakhapatnam', name: 'Visakhapatnam', lat: 17.687, lon: 83.219, pop: 2_300_000 },
  { id: 'kochi',         name: 'Kochi',         lat: 9.931,  lon: 76.267, pop: 2_100_000 },
  { id: 'kozhikode',     name: 'Kozhikode',     lat: 11.259, lon: 75.780, pop: 2_000_000 },
  { id: 'chandigarh',    name: 'Chandigarh',    lat: 30.733, lon: 76.779, pop: 1_200_000 },
  { id: 'guwahati',      name: 'Guwahati',      lat: 26.145, lon: 91.736, pop: 1_100_000 },
];

export const PLACES = [
  { id: 'town', name: 'a town of 10,000', label: 'Town of 10,000', N: 10_000 },
  { id: 'district', name: 'a district of 5 lakh', label: 'District of 5 lakh', N: 500_000 },
  ...CITIES.map(c => ({ id: c.id, name: c.name, label: c.name, N: c.pop })),
  { id: 'custom', name: 'a custom population', label: 'Custom size', N: null },
];

export function getPlace(id) {
  return PLACES.find(p => p.id === id) || PLACES[0];
}
