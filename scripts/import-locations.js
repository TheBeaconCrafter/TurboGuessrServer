#!/usr/bin/env node
'use strict';
// Builds data/locations.json from the catalogue of the app:
//   node scripts/import-locations.js <TurboGuessr>/TurboGuessr/Resources/Locations.json <commit>
const fs = require('node:fs');
const path = require('node:path');
const { locationId, validateLocations } = require('../src/locations');

const [source, commit] = process.argv.slice(2);
if (!source || !/^[0-9a-f]{7,40}$/.test(commit ?? '')) {
    console.error('Usage: import-locations.js <Locations.json> <commit of the app>');
    process.exit(1);
}
const { countries, landmarks } = JSON.parse(fs.readFileSync(source, 'utf8'));
const places = new Map();
let duplicates = 0;
function add(name, country, latitude, longitude, landmark) {
    const id = locationId(latitude, longitude);
    if (places.has(id)) { duplicates++; return; }
    places.set(id, { id, name, country, latitude, longitude, ...(landmark && { landmark }) });
}
// Landmarks first: when a town has the same spot, the name of the landmark is the better one.
for (const [name, country, latitude, longitude] of landmarks) add(name, country, latitude, longitude, true);
for (const [country, list] of Object.entries(countries)) {
    for (const [name, latitude, longitude] of list) add(name, country, latitude, longitude);
}
const locations = validateLocations([...places.values()].sort((a, b) =>
    a.country.localeCompare(b.country, 'en') || a.latitude - b.latitude || a.longitude - b.longitude));
const lines = locations.map((place) => '    ' + JSON.stringify(place)).join(',\n');
fs.writeFileSync(path.join(__dirname, '..', 'data', 'locations.json'),
    `{\n  "source": ${JSON.stringify({ app: 'TurboGuessr', commit })},\n  "locations": [\n${lines}\n  ]\n}\n`);
console.log(`${locations.length} locations in ${new Set(locations.map((place) => place.country)).size} countries, ${duplicates} duplicates left out`);
