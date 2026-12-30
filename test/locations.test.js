'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadLocations, locationId, validateLocations } = require('../src/locations');

const root = path.join(__dirname, '..');
const locations = loadLocations(path.join(root, 'data', 'locations.json'));

function legacyPlaces() {
    return fs.globSync('resources/**/*.json', { cwd: root }).flatMap((file) =>
        JSON.parse(fs.readFileSync(path.join(root, file), 'utf8').trim().replace(/,\s*([\]}])/g, '$1')));
}

test('the catalogue is complete and free of duplicates', () => {
    assert.equal(locations.length, 5979);
    assert.equal(new Set(locations.map((place) => place.id)).size, 5979);
    assert.equal(new Set(locations.map((place) => place.country)).size, 45);
    assert.equal(locations.filter((place) => place.landmark).length, 140);
});

test('countries that version 1 did not have are included', () => {
    const countries = new Set(locations.map((place) => place.country));
    for (const code of ['EE', 'IL', 'IN', 'LT', 'LV', 'MX', 'PR', 'TH']) assert.ok(countries.has(code), code);
});

test('the places of version 1 with imagery are still there', () => {
    const exact = new Set(locations.map((place) => `${place.latitude},${place.longitude}`));
    const legacy = new Map(legacyPlaces().map((place) => [`${place.latitude},${place.longitude}`, place]));
    assert.equal(legacy.size, 2979);
    const rounded = ({ latitude, longitude }) => `${Number(latitude.toFixed(5))},${Number(longitude.toFixed(5))}`;
    assert.ok([...legacy.values()].filter((place) => exact.has(rounded(place))).length >= 2870);
});

test('ids are the keys that the app uses', () => {
    assert.equal(locationId(48.8731, 2.2957), '48.8731,2.2957');
    assert.equal(locationId(-23.38032, 150.5), '-23.3803,150.5000');
});

test('broken catalogues are rejected', () => {
    const place = { id: '1.0000,2.0000', name: 'A', country: 'DE', latitude: 1, longitude: 2 };
    assert.throws(() => validateLocations([]), /empty/);
    assert.throws(() => validateLocations([place, place]), /Duplicate/);
    assert.throws(() => validateLocations([{ ...place, latitude: 91 }]), /coordinate/);
    assert.throws(() => validateLocations([{ ...place, latitude: '1' }]), /coordinate/);
    assert.throws(() => validateLocations([{ ...place, id: '1,2' }]), /id/);
    assert.throws(() => validateLocations([{ ...place, country: 'Germany' }]), /country/);
});
