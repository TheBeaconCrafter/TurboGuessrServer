![TurboGuessr Preview](https://bcnlab.org/host/img/TurboGuessrPreview.png)

# TurboGuessr Quiz Server

[![GitHub release (latest by date including pre-releases)](https://img.shields.io/github/v/release/TheBeaconCrafter/TurboGuessrServer?include_prereleases)](https://img.shields.io/github/v/release/TheBeaconCrafter/TurboGuessrServer?include_prereleases)
[![GitHub last commit](https://img.shields.io/github/last-commit/TheBeaconCrafter/TurboGuessrServer)](https://img.shields.io/github/last-commit/TheBeaconCrafter/TurboGuessrServer)
[![GitHub issues](https://img.shields.io/github/issues-raw/TheBeaconCrafter/TurboGuessrServer)](https://img.shields.io/github/issues-raw/TheBeaconCrafter/TurboGuessrServer)
[![GitHub pull requests](https://img.shields.io/github/issues-pr/TheBeaconCrafter/TurboGuessrServer)](https://img.shields.io/github/issues-pr/TheBeaconCrafter/TurboGuessrServer)
[![GitHub](https://img.shields.io/github/license/TheBeaconCrafter/TurboGuessrServer)](https://img.shields.io/github/license/TheBeaconCrafter/TurboGuessrServer)

Download on the AppStore: https://apps.apple.com/us/app/turboguessr-geoguessr-quiz/id6480343469

This server creates daily quizzes for TurboGuessr.

## How it works

| Path | Answer |
| --- | --- |
| `/dailyset` | Five places as `[{"name", "latitude", "longitude"}]`, the same for everyone until 1 AM in New York. All versions of the app read this, so never change these fields. 10 requests a minute for each client. |
| `/healthz` | Version, day number and state of the server |

The set of the day is stored in `output/` and survives restarts. `output/` and `secret/` are not part of the repository.

The server runs HTTPS on port 4350, directly for old versions of the app and behind a reverse proxy on the same machine for new ones. Only a proxy on the loopback interface may name the client in `X-Forwarded-For`.

`secret/` holds the certificate (`bcnlab.org_ssl_certificate.cer`), its key (`_.bcnlab.org_private_key.key`) and `intermediate1.cer`, `intermediate2.cer`. Changed files are picked up within a minute. A pair that is expired or does not match is ignored.

`PORT`, `TLS_DIR` and `OUTPUT_DIR` change the defaults.

## Development

Needs Node.js 22 or newer.

```sh
npm ci
npm test
```

## Locations

`data/locations.json` is the catalogue of the app. The id of a place is its coordinate with four decimals, the same key that the app uses. To update it after the app got new places:

```sh
node scripts/import-locations.js <TurboGuessr>/TurboGuessr/Resources/Locations.json <commit of the app>
npm test
```

`resources/` holds the lists of version 1. The server does not use them any more: places without Look Around imagery are missing in the new catalogue.

Our terms of use: https://bcnlab.org/legal/tos
