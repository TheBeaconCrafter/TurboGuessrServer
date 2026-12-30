'use strict';
const express = require('express');
const { rateLimit } = require('express-rate-limit');

const REQUESTS_PER_MINUTE = 10;

function createApp({ daily, version, log = console }) {
    const app = express();
    app.disable('x-powered-by');
    // Apache runs on this machine and appends the address of the client to X-Forwarded-For.
    // Only that last hop is believed. Clients that connect to the port directly are not
    // on the loopback interface, so whatever they send in the header is ignored.
    app.set('trust proxy', 'loopback');

    app.use('/dailyset', rateLimit({
        windowMs: 60_000,
        limit: REQUESTS_PER_MINUTE,
        message: 'Too many requests, please try again later.',
    }));
    app.get('/dailyset', (req, res) => {
        const { set } = daily.current();
        res.set({ 'Cache-Control': 'public, max-age=0', 'Content-Disposition': 'attachment; filename="dailyset.json"' });
        res.json(set);
    });

    app.get('/healthz', (req, res) => {
        const { day, set } = daily.current();
        res.set('Cache-Control', 'no-store').json({ status: 'ok', version, day, places: set.length });
    });

    app.use((error, req, res, next) => {
        const status = error.status >= 400 && error.status < 500 ? error.status : 500;
        if (status === 500) log.error('Request failed:', error);
        res.status(status).json({ error: status === 500 ? 'Internal error' : 'Bad request' });
    });
    return app;
}

module.exports = { REQUESTS_PER_MINUTE, createApp };
