# Task: <short name>

<Fill in every section: the agent has seen no other conversation.>

Repo: Lightkeepers site, on a branch from `develop`. Read `AGENTS.md` first.

## Goal

<What should be true afterwards, in one or two sentences.>

## Background

<Why, decisions already made, what was tried, links to ADRs and key files.>

## Files you may change

- <path> (if the work needs any other file, stop and report)

## Off limits

- <path, or what another running task owns>
- `.env`, `src/lib/types/database.types.ts`, commits and pushes unless stated here

## Depends on

<Tasks that must be merged first, or "nothing".>

## Rules that must hold

<For logic changes: what must be true for every input, one sentence each. The agent tests these (`AGENTS.md`, "Prove logic changes"). Otherwise "none".>

## Checks to run

- `pnpm check` and `pnpm test:unit`
- <Playwright spec or manual check, if pages changed>

## Done when

- <a result someone else can check>

## Report

Files changed, check results, what you broke on purpose and which test caught it, and anything unverified, skipped or surprising.
