'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { CERTIFICATE, KEY, loadTls, reloadOnChange } = require('../src/tls');

// Keys are made for each run. Never put a real or a test key into this repository.
function makePair(root, name, days = 30) {
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', String(days), '-subj', `/CN=${name}`,
        '-addext', 'subjectAltName=DNS:localhost', '-keyout', path.join(directory, KEY), '-out', path.join(directory, CERTIFICATE)], { stdio: 'ignore' });
    return directory;
}

function temporary(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tgserver-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    return root;
}

function get(port, route = '/') {
    return new Promise((resolve, reject) => {
        https.get({ host: 'localhost', port, path: route, rejectUnauthorized: false, agent: false }, (response) => {
            const subject = response.socket.getPeerCertificate().subject.CN;
            let body = '';
            response.on('data', (chunk) => { body += chunk; }).on('end', () => resolve({ status: response.statusCode, body, subject }));
        }).on('error', reject);
    });
}

test('a new certificate is used without a restart, a broken one is not', async (t) => {
    const root = temporary(t);
    const live = makePair(root, 'old'), next = makePair(root, 'new');
    const server = https.createServer(loadTls(live), (req, res) => res.end('ok')).listen(0);
    await once(server, 'listening');
    const messages = [], log = { log: (...args) => messages.push(args.join(' ')), error: (...args) => messages.push(args.join(' ')) };
    const timer = reloadOnChange(server, live, { interval: 20, log });
    t.after(() => { clearInterval(timer); server.close(); });
    const { port } = server.address();

    assert.equal((await get(port)).subject, 'old');
    fs.copyFileSync(path.join(next, KEY), path.join(live, KEY));
    await sleep(120);
    assert.equal((await get(port)).subject, 'old');
    assert.equal(messages.filter((message) => message.includes('does not belong')).length, 1);
    fs.copyFileSync(path.join(next, CERTIFICATE), path.join(live, CERTIFICATE));
    await sleep(120);
    assert.equal((await get(port)).subject, 'new');
});

test('the server starts, keeps its set over a restart and stops cleanly', async (t) => {
    const root = temporary(t);
    const tls = makePair(root, 'app');
    const port = 20_000 + Math.floor(Math.random() * 20_000);
    async function run() {
        const child = spawn(process.execPath, ['app.js'], {
            cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: port, TLS_DIR: tls, OUTPUT_DIR: path.join(root, 'output') },
        });
        t.after(() => child.kill('SIGKILL'));
        for await (const chunk of child.stdout) if (String(chunk).includes('listening')) break;
        const response = await get(port, '/dailyset');
        assert.equal(response.status, 200);
        child.kill('SIGINT');
        const [code] = await once(child, 'exit');
        assert.equal(code, 0);
        return response.body;
    }
    const first = await run();
    assert.equal(JSON.parse(first).length, 5);
    assert.equal(await run(), first);
});
