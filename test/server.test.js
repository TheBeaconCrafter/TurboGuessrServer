'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp, REQUESTS_PER_MINUTE } = require('../src/server');

const set = Array.from({ length: 5 }, (_, index) => ({ name: '', latitude: index + 0.5, longitude: -index }));

async function serve(t, daily = { current: () => ({ day: 1, set }) }, peer) {
    const errors = [];
    const app = createApp({ daily, version: '9.9.9', log: { error: (...args) => errors.push(args) } });
    const server = http.createServer(app);
    // Pretends that every connection comes from this address instead of from this machine.
    if (peer) server.prependListener('connection', (socket) => Object.defineProperty(socket, 'remoteAddress', { value: peer }));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.close(); server.closeAllConnections(); });
    const port = server.address().port;
    const get = (path, forwarded) =>
        fetch(`http://127.0.0.1:${port}${path}`, { headers: forwarded ? { 'X-Forwarded-For': forwarded } : {} });
    return { app, get, errors };
}

test('/dailyset has the shape that old and new apps decode', async (t) => {
    const { get } = await serve(t);
    const response = await get('/dailyset');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(response.headers.get('content-disposition'), 'attachment; filename="dailyset.json"');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=0');
    assert.ok(response.headers.get('etag'));
    assert.equal(response.headers.get('x-powered-by'), null);
    const body = await response.json();
    assert.ok(Array.isArray(body) && body.length === 5);
    for (const place of body) {
        assert.deepEqual(Object.keys(place), ['name', 'latitude', 'longitude']);
        assert.equal(typeof place.latitude, 'number');
        assert.equal(typeof place.longitude, 'number');
    }
});

test('clients behind Apache have separate limits', async (t) => {
    const { get } = await serve(t);
    for (let i = 0; i < REQUESTS_PER_MINUTE; i++) assert.equal((await get('/dailyset', '203.0.113.5')).status, 200);
    assert.equal((await get('/dailyset', '203.0.113.5')).status, 429);
    assert.equal((await get('/dailyset', '203.0.113.6')).status, 200);
});

test('a made-up X-Forwarded-For does not get around the limit behind Apache', async (t) => {
    const { get } = await serve(t);
    // Apache appends the real address to whatever the client sent.
    for (let i = 0; i < REQUESTS_PER_MINUTE; i++) assert.equal((await get('/dailyset', `198.51.100.${i}, 203.0.113.5`)).status, 200);
    assert.equal((await get('/dailyset', '127.0.0.1, 203.0.113.5')).status, 429);
});

test('only the loopback interface is a trusted proxy', async (t) => {
    const { app } = await serve(t);
    const trusted = app.get('trust proxy fn');
    for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal(trusted(address, 0), true, address);
    for (const address of ['10.0.0.1', '192.168.1.1', '100.64.0.1', '172.17.0.1', '203.0.113.5', 'fd00::1']) assert.equal(trusted(address, 0), false, address);
});

test('direct clients cannot choose their address', async (t) => {
    const { get } = await serve(t, undefined, '203.0.113.9');
    for (let i = 0; i < REQUESTS_PER_MINUTE; i++) assert.equal((await get('/dailyset', `198.51.100.${i}`)).status, 200);
    assert.equal((await get('/dailyset', '198.51.100.99')).status, 429);
});

test('/healthz reports the state, / stays a 404', async (t) => {
    const { get } = await serve(t);
    assert.deepEqual(await (await get('/healthz')).json(), { status: 'ok', version: '9.9.9', day: 1, places: 5 });
    assert.equal((await get('/')).status, 404);
});

test('errors do not reveal anything', async (t) => {
    const { get, errors } = await serve(t, { current() { throw new Error('/home/secret'); } });
    for (const path of ['/dailyset', '/healthz']) {
        const response = await get(path);
        assert.equal(response.status, 500);
        assert.deepEqual(await response.json(), { error: 'Internal error' });
    }
    assert.equal(errors.length, 2);
});
