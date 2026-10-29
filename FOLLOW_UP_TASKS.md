# Orbit CRM - Follow-up Tasks

Created: October 27, 2026

This is a deferred backlog for future additions. No application changes are
requested now. Implement an item only when explicitly requested.

## 1. Friendly public form URLs

Status: Deferred

Current form links contain a random form ID. This identifies the form and its
campaign; it is not an API key or password.

Goal: offer readable links such as `/form/project-enquiry` instead of displaying
the random ID in the public URL.

Proposed scope:

- [ ] Add a unique, human-readable slug for each hosted form.
- [ ] Let administrators choose the slug when creating a form in Integrations.
- [ ] Validate slug format and reject duplicates with a clear error.
- [ ] Use the readable URL for the Open form and Copy link actions.
- [ ] Preserve internal form IDs, campaign attribution, and existing random-ID links.
- [ ] Keep public submission, consent checks, scoring, assignment, and retry
  deduplication unchanged.
- [ ] Respect paused/disabled forms regardless of which URL is used.
- [ ] Cover readable links, duplicate slugs, disabled forms, and legacy links
  with API/browser tests; update the README.

Decisions for implementation time:

- Choose how existing forms receive their first slug.
- Decide whether slugs can be renamed; if so, preserve old shared links.

Likely implementation areas:

- `server\integrations.mjs`: form storage, additive migration, and lookup.
- `src\App.tsx` and `src\PublicLeadForm.tsx`: public form routing/loading.
- `src\SalesPages.tsx`: administrator form creation and share links.
- `tests\leads.test.mjs` and `tests\browser\crm.spec.ts`: regression coverage.

## Future additions

Append new ideas below using this template. Proposed scope is not approval to
implement.

### Task title

Status: Idea / Deferred / Ready / In progress / Done

Goal:

Scope:

- [ ] Describe the requested change.

Acceptance criteria:

- [ ] Describe the observable outcome.

Dependencies / decisions:

- Note prerequisites or decisions needed before implementation.
