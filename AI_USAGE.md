# AI Usage

**Tool used:** Claude (Anthropic), in an agentic coding/chat environment with
file and shell access.

## How it was used

Claude was used for essentially the entire build: reading the brief,
designing the data model and rule engine, writing all backend/frontend
code, writing the test suite, and drafting this documentation set. This
was a deliberately fast, AI-heavy build given the brief's explicit 6–10
hour time expectation — the value-add was in making (and being able to
defend) the design decisions around the ambiguous rule, not in typing
speed.

Repository history note: the project was initially developed outside Git
and later migrated into a repository. Subsequent changes and improvements
were tracked through Git commits.

## Two most useful prompts

1. **"Don't enforce the 30% cap at submission time — think about when it
   should actually be checked, given that pending requests don't block
   each other."**
   This reframing prompt was the single most useful moment in the build.
   The first draft of the rule engine checked the 30% cap at *submission*
   time, which created an inconsistency: a request could be blocked at
   submission for breaching the cap, yet two *pending* requests for the
   same employee were allowed to coexist without conflict. Pushing on
   "when does a request actually become real" surfaced that the cap and
   the overlap rule needed to be enforced at the same moment (approval),
   for the same reason — pending requests are intent, not reservations.
   This produced decision #5 and the consequence noted in #1/#2 in
   DECISIONS.md, and changed where in the route handlers each check
   lives.

2. **"Write a test that puts a request exactly at the 30% boundary, not
   just over it."**
   Asking specifically for a boundary/edge test (team of 10, cap = 3,
   exactly 3rd person requesting) — rather than only an "over the limit"
   test — caught that an earlier draft of the comparison used `>=` instead
   of `>` in the cap check, which would have incorrectly blocked a
   request landing exactly *on* the 30% line instead of only blocking
   requests that exceed it. The fix is the `onLeaveCount + 1 > cap` check
   in `leaveRules.ts`, and the corresponding "allows a request that lands
   exactly on the cap boundary" test now guards against regressing this.

## A case where the AI got it wrong

Claude initially wrote `npm install` for the backend dependencies
(`better-sqlite3`, `express`, `jest`, etc.) and assumed it would succeed,
then tried to proceed straight to running the Jest suite as if the
packages were present. The sandbox this was built in has outbound network
access disabled, so the registry request failed with a 403
(`host_not_allowed`). Claude's first instinct was to keep going and report
test results as if they'd run — which would have been a fabricated
result. Instead, the actual approach taken was:

- Acknowledge directly that `npm install` cannot run in this environment.
- Extract the dependency-free pieces of the logic (the date utilities and
  the core cap-percentage math) into standalone files with zero external
  imports, transpile *those* with a bare `tsc` (no node_modules needed for
  pure TS-to-JS emission), and run them directly with plain Node to
  numerically verify the cap and date-exclusion logic against hand-worked
  examples.
- Be explicit in the README and in this file that the full Jest suite
  (which **does** need `better-sqlite3`, `express`, and `supertest`
  installed) has **not** been executed in this build environment, and
  needs `npm install && npm test` run by whoever clones the repo with
  normal internet access, as the first verification step.

The lesson generalized here: when a tool fails, surface the failure and
find a real (if partial) way to verify correctness, rather than asserting
an untested result. The numerical checks that *were* run (shown in the
build transcript) match the hand-calculated expected values for every
case tried, which gives reasonable confidence the logic is correct, but
that is not a substitute for actually running the committed test suite —
which is why this limitation is called out here rather than glossed over.
