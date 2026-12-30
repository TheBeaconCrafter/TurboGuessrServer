'use strict';
const fs = require('node:fs');

/** Stable id of a place: its coordinate with four decimals, the same as `Place.key` in the app. */
function locationId(latitude, longitude) {
    return `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
}

function isCoordinate({ latitude, longitude }) {
    return Number.isFinite(latitude) && Math.abs(latitude) <= 90
        && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

/** Throws on the first problem, so a broken catalogue can never be deployed or drawn from. */
function validateLocations(locations) {
    if (!Array.isArray(locations) || locations.length === 0) throw new Error('The catalogue is empty');
    const ids = new Set();
    for (const place of locations) {
        const label = JSON.stringify(place);
        if (!isCoordinate(place)) throw new Error(`Invalid coordinate: ${label}`);
        if (place.id !== locationId(place.latitude, place.longitude)) throw new Error(`Wrong id: ${label}`);
        if (typeof place.name !== 'string') throw new Error(`Missing name: ${label}`);
        if (!/^[A-Z]{2}$/.test(place.country)) throw new Error(`Invalid country: ${label}`);
        if (ids.has(place.id)) throw new Error(`Duplicate id: ${label}`);
        ids.add(place.id);
    }
    return locations;
}

function loadLocations(file) {
    return validateLocations(JSON.parse(fs.readFileSync(file, 'utf8')).locations);
}

module.exports = { isCoordinate, loadLocations, locationId, validateLocations };
