# Design Decisions

This document covers the ambiguous points in the brief, the alternatives
considered, and why each call was made. Three are required; five are
documented because all five surfaced naturally while building the rule
engine and each one materially changes behaviour.

## 1. What does "30%" mean for a team of 4 (or any size)?

**Decision:** `cap = max(1, floor(team_size * 0.3))`.

- A team of 4 → floor(1.2) = 1.
- A team of 3 → floor(0.9) = 0, but the minimum-1 floor kicks in → 1.
- A team of 10 → floor(3.0) = 3.

**Alternatives considered:**
- *Round to nearest* — rejected because it can produce a cap that, for
  some team sizes, allows **more** than 30% (e.g. team of 5: round(1.5) = 2,
  which is 40%). The rule says "no more than 30%", so rounding up anywhere
  risks violating the stated ceiling.
- *Strict floor with no minimum* — rejected because it would mean teams of
  1–3 people could *never* take leave (floor(0.9) = 0), which is an
  unreasonable real-world outcome and likely not the intent of the rule.

The minimum-1 floor is the one place we deliberately allow the *effective*
percentage to exceed 30% for very small teams, because the alternative
(nobody on a 3-person team can ever take a day off) is clearly worse.

## 2. Does the 30% rule apply per-day or to the whole range?

**Decision:** Per working day. A 5-day request is evaluated as 5
independent day-checks against that day's existing approved leave.

**Why:** The rule is about how many people are simultaneously out on a
given working day — that's inherently a daily quantity, not a property of
a date range. Applying it to "the whole range" doesn't have a coherent
definition (over the whole range, do you take the max daily count? the
average? the rule text doesn't say), so per-day is both the most literal
reading and the only one that maps cleanly onto a single check.

**Consequence:** A single multi-day request can be valid for some days
and invalid for others. We reject the *entire* request if **any** working
day in the range would breach the cap, rather than partially approving a
request day-by-day — a request that's "half approved" isn't a sensible
unit for a manager to act on. The error message names the first
offending date so the manager (or employee) knows exactly which day is
the problem.

## 3. What happens when a request includes a Saturday or Sunday?

**Decision:** The request is accepted as submitted (we don't block or
strip weekend dates from the input), but weekend dates are excluded from
every calculation: they never count toward the 30% cap and never consume
leave balance. The rule explicitly states "Weekends are not working
days," so they're inert for business-rule purposes — but rejecting the
*submission* outright would be unhelpful if someone reasonably submits a
Friday–Monday range to mean "I'm out Friday and Monday."

**Alternative considered:** Reject any request whose range touches a
weekend. Rejected — overly strict for the common "long weekend" case, and
not actually required by the stated rule.

## 4. What happens to a public holiday that falls inside a leave range?

**Decision:** Same treatment as weekends — the holiday date stays in the
stored request range (for display/record purposes) but is excluded from
both the 30%-cap day-count and the leave-balance count. This directly
follows the rule text: "Public holidays do not count against the
employee's leave balance."

**Consequence:** If a holiday is the *only* working-day-adjacent date in
an otherwise weekend-bounded request, the request can have zero
"chargeable" days and will never breach the cap (see test: "a request
entirely on weekends/holidays never breaches").

## 5. What does "overlapping" mean when one request is pending and
   another is approved?

**Decision:** Only **approved** requests block new submissions and other
approvals for the same employee. Two pending requests for the same
employee may coexist in the system simultaneously.

**Why:** Pending requests represent *intent*, not a reserved leave slot.
A manager hasn't acted on them yet, so they shouldn't lock out other
options. The conflict naturally resolves itself: if a manager approves
one pending request, then tries to approve a second one that overlaps it,
the second approval will fail the overlap check at that point (we
re-validate both rules at approval time, not just at submission time).

**Where the cap is enforced:** Because pending requests don't reserve a
seat, the 30% cap is **not** checked at submission time — only at
approval time. This is consistent with the overlap decision: nothing is
"real" (counted against any limit) until it's approved. A request can sit
pending even if approving it *right now* would breach the cap; the
manager finds that out when they try to approve it, with a clear error
explaining why.

## Other smaller calls worth noting

- **Timezone handling:** all dates are treated as plain calendar dates
  (`YYYY-MM-DD`), parsed as UTC internally purely to avoid local-timezone
  off-by-one bugs in day arithmetic. There is no time-of-day concept
  anywhere in the system — leave is always whole calendar days.
- **Rejection is final but not destructive:** rejected requests stay in
  the table (visible, struck through by status) rather than being
  deleted, so there's a record of what was asked and declined. There's no
  "resubmit" flow — the employee would submit a new request.
