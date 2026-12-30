'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { isCoordinate, locationId } = require('./locations');

const SET_SIZE = 5;
const RESET_HOUR = 1;
const HISTORY_DAYS = 60;
const DAY = 86_400_000;

const newYork = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric',
});

/**
 * A running day number that ticks over at 1 AM in New York, in summer and in winter.
 * The same as `DailyCalendar.day` in the app (days since 1 January 2000).
 */
function dayNumber(date) {
    const parts = Object.fromEntries(newYork.formatToParts(date).map(({ type, value }) => [type, Number(value)]));
    const days = (Date.UTC(parts.year, parts.month - 1, parts.day) - Date.UTC(2000, 0, 1)) / DAY;
    return parts.hour < RESET_HOUR ? days - 1 : days;
}

// lastsaved.txt keeps the format of version 1, which always wrote UTC-4 and called it EDT.
function formatSaved(date) {
    return new Date(date.getTime() - 4 * 3_600_000).toISOString().replace('T', ' ').slice(0, 19) + ' EDT';
}

function parseSaved(text) {
    const match = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) EDT$/.exec(text.trim());
    const date = match && new Date(`${match[1]}T${match[2]}-04:00`);
    return date && !Number.isNaN(date.getTime()) ? date : null;
}

function writeAtomic(file, content) {
    const temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, content);
    fs.renameSync(temporary, file);
}

function readJson(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

/**
 * Five places from five different countries. Like in the app, big countries come up
 * only mildly more often, and places of the last weeks are avoided.
 */
function drawSet(locations, recent = new Set(), random = () => crypto.randomInt(2 ** 47) / 2 ** 47) {
    const pools = new Map();
    for (const place of locations) {
        if (!pools.has(place.country)) pools.set(place.country, []);
        pools.get(place.country).push(place);
    }
    if (pools.size < SET_SIZE) throw new Error(`The catalogue needs at least ${SET_SIZE} countries`);
    const result = [];
    while (result.length < SET_SIZE) {
        const candidates = [...pools];
        let pick = random() * candidates.reduce((sum, [, places]) => sum + Math.sqrt(places.length), 0);
        const [country, places] = candidates.find(([, list]) => (pick -= Math.sqrt(list.length)) < 0) ?? candidates.at(-1);
        const fresh = places.filter((place) => !recent.has(place.id));
        const pool = fresh.length > 0 ? fresh : places;
        result.push(pool[Math.floor(random() * pool.length)]);
        pools.delete(country);
    }
    return result;
}

/** Holds the set of the day. It survives restarts and changes only at the reset. */
class DailySets {
    constructor({ locations, directory, now = () => new Date(), log = console }) {
        Object.assign(this, { locations, now, log });
        fs.mkdirSync(directory, { recursive: true });
        this.files = {
            set: path.join(directory, 'dailyset.json'),
            saved: path.join(directory, 'lastsaved.txt'),
            history: path.join(directory, 'history.json'),
        };
        this.state = this.read();
    }

    read() {
        const set = readJson(this.files.set);
        let saved = null;
        try { saved = parseSaved(fs.readFileSync(this.files.saved, 'utf8')); } catch { /* first start */ }
        if (!saved || !Array.isArray(set) || set.length < SET_SIZE || !set.every((place) => place && isCoordinate(place))) return null;
        return { day: dayNumber(saved), set };
    }

    /** The set for right now. Draws a new one when the day has changed. */
    current() {
        const now = this.now(), day = dayNumber(now);
        if (!this.state || this.state.day < day) this.generate(now, day);
        return this.state;
    }

    generate(now, day) {
        const stored = readJson(this.files.history);
        const history = (Array.isArray(stored) ? stored : []).filter((entry) => entry?.day > day - HISTORY_DAYS && Array.isArray(entry.ids));
        if (this.state) history.push({ day: this.state.day, ids: this.state.set.map((place) => locationId(place.latitude, place.longitude)) });
        const places = drawSet(this.locations, new Set(history.flatMap((entry) => entry.ids)));
        // Exactly the fields of version 1. Old apps read this too.
        this.state = { day, set: places.map(({ name, latitude, longitude }) => ({ name, latitude, longitude })) };
        this.log.log(`[${now.toISOString()}] New daily set for day ${day}: ${places.map((place) => place.id).join(' ')}`);
        try {
            writeAtomic(this.files.history, JSON.stringify(history));
            writeAtomic(this.files.set, JSON.stringify(this.state.set));
            writeAtomic(this.files.saved, formatSaved(now));
        } catch (error) {
            // Everyone still gets the same set until the next restart.
            this.log.error('Could not save the daily set:', error.message);
        }
    }
}

module.exports = { DailySets, SET_SIZE, dayNumber, drawSet, formatSaved, parseSaved };
