# ADR-0033: Companion upload format ownership

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** Site validator test, companion serialization test and companion CI fixture comparison

## Context

The companion builds snapshots in a private repository and the public site
validates them. Either repository can change independently, and installed
companions can continue sending their existing format after a site deployment.

## Decision

The site owns the upload format. The [upload reference](../docs/sync-upload.md)
and its [example](../docs/sync-upload.example.json) define the contract.
The site tests that the example passes validation and the companion tests
that its output exactly matches an identical copy.

Keep accepting older installed companions' payloads. When the format changes,
retain an example and site acceptance coverage for each older format. Update
the reference, current example and both repositories' tests together.

## Consequences

Each repository can test its side with synthetic data. Companion CI compares
its example with the site's `develop` branch, so a fixture change requires
the site change to land before the companion check can pass.