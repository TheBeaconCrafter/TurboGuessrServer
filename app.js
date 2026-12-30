'use strict';
const https = require('node:https');
const path = require('node:path');
const { version } = require('./package.json');
const { loadLocations } = require('./src/locations');
const { DailySets } = require('./src/daily');
const { createApp } = require('./src/server');
const { loadTls, reloadOnChange } = require('./src/tls');

const port = Number(process.env.PORT || 4350);
const tlsDir = path.resolve(__dirname, process.env.TLS_DIR || 'secret');
const outputDir = path.resolve(__dirname, process.env.OUTPUT_DIR || 'output');

const locations = loadLocations(path.join(__dirname, 'data', 'locations.json'));
const daily = new DailySets({ locations, directory: outputDir });
daily.current();

const server = https.createServer(loadTls(tlsDir), createApp({ daily, version }));
reloadOnChange(server, tlsDir);
server.listen(port, () => {
    console.log(`TurboGuessrServer V ${version} listening on https://localhost:${port} with ${locations.length} locations`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
        server.close(() => process.exit(0));
        server.closeIdleConnections();
        // pm2 kills the process after 1.6 seconds.
        setTimeout(() => process.exit(0), 1200).unref();
    });
}
