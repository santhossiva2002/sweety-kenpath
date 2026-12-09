# Demo walkthrough (2–3 minutes)

Use the seeded *fictional* account. Avoid filming terminal secrets or real health records.

1. **0:00–0:25 — Login.** Show the login screen, sign in with the demo account from the README, and point out the date selector.
2. **0:25–1:10 — Record a reading.** On today’s date, use an unused meal slot and add a whole number such as 118. Try adding that same slot again and show the validation message. Edit the saved reading, refresh to show persistence, then remove it.
3. **1:10–1:55 — Reports.** Show the selected day's readings, month-to-date, then the previous full month. Explain that the previous month stops at its own last day. Show an empty date as well if convenient.
4. **1:55–2:25 — Explain the code.** The Express API gets the caller from the session. Database queries scope each record to that user. PostgreSQL enforces the unique (user, date, slot) rule so duplicate requests cannot sneak past a front-end check. Aggregate reports use explicit date ranges. Open or describe the integration tests for isolation and month boundaries.

Run the app once before recording. Make sure the public link you intend to send opens from a signed-out browser and contains no real .env file, credentials, or demo footage with personal data. Send the repo link and video or screenshots by replying to the existing Kenpath assignment thread yourself. Be transparent about any help you used, and only describe implementation and test results you’ve reviewed.
