# Publishing `pydanfoss-cloud` to PyPI

`pydanfoss-cloud` is the Home-Assistant-free library behind this integration (cloud
client, gateway keys, local tunnel, cloud-MQTT codec and link, the `danfoss2mqtt` daemon). Since
2026-11-22 it is released from **its own repository, `aghulas/pydanfoss-cloud`**, not from this
one. Latest release: see PyPI.

## Releasing (in `aghulas/pydanfoss-cloud`)

Publication uses PyPI **Trusted Publishing** (OIDC): no API token, nothing secret to configure.

1. Bump `version` in that repository's `pyproject.toml`; merge.
2. Create the tag `vX.Y.Z` and **publish** a GitHub release on it (a draft triggers nothing).
3. The `publish.yml` workflow (environment `pypi`) builds the wheel and the sdist and uploads them
   with provenance.

A PyPI version cannot be replaced: check the version and the notes before publishing the release.
After the upload, check the per-version endpoint rather than the project page (the aggregate is
cached for about a minute).

## Consumers

| Consumer | How it depends on the library |
|---|---|
| This integration | `pydanfoss-cloud>=0.15.2,<0.16` in `manifest.json` (Home Assistant installs it from PyPI); same range in `requirements*.txt` |
| MCP connector `danfoss-ally-mcp` | `pydanfoss-cloud` from PyPI, with the `mqtt` extra |
| `danfoss2mqtt` add-on | Pins an exact `pydanfoss-cloud[mqtt]` version in its image |

## Rules

- The API is **unofficial**: consumers pin a lower bound or an exact version, never `latest`.
- A library change is made and released in `aghulas/pydanfoss-cloud`, then the range is bumped here
  (`manifest.json`, `requirements.txt`, `requirements-dev.txt`) and noted in `CHANGELOG.md`.
- The extras are `local` (tinytuya, Zigbee tunnel) and `mqtt` (paho-mqtt, cloud-MQTT link).
- The official Danfoss OAuth2 path stays out of the library (`docs/reuse.md`).
