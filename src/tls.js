'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const KEY = '_.bcnlab.org_private_key.key';
const CERTIFICATE = 'bcnlab.org_ssl_certificate.cer';
const INTERMEDIATES = ['intermediate1.cer', 'intermediate2.cer'];

/** Reads the certificate with its chain. Throws if the key belongs to another certificate. */
function loadTls(directory) {
    const read = (name) => fs.readFileSync(path.join(directory, name), 'utf8');
    const key = read(KEY), leaf = read(CERTIFICATE);
    if (!new crypto.X509Certificate(leaf).checkPrivateKey(crypto.createPrivateKey(key))) {
        throw new Error('The private key does not belong to the certificate');
    }
    const chain = INTERMEDIATES.filter((name) => fs.existsSync(path.join(directory, name))).map(read);
    return { key, cert: [leaf, ...chain].map((pem) => pem.trim()).join('\n') + '\n' };
}

/** Uses a replaced certificate without a restart. A broken or half-written pair is ignored and tried again. */
function reloadOnChange(server, directory, { interval = 60_000, log = console } = {}) {
    let active = JSON.stringify(loadTls(directory)), problem;
    return setInterval(() => {
        try {
            const options = loadTls(directory), next = JSON.stringify(options);
            if (next !== active) {
                if (new Date(new crypto.X509Certificate(options.cert).validTo) < new Date()) throw new Error('The certificate has expired');
                server.setSecureContext(options);
                active = next;
                log.log('Using the new TLS certificate');
            }
            problem = undefined;
        } catch (error) {
            if (error.message !== problem) log.error('Keeping the current TLS certificate:', error.message);
            problem = error.message;
        }
    }, interval).unref();
}

module.exports = { CERTIFICATE, INTERMEDIATES, KEY, loadTls, reloadOnChange };
