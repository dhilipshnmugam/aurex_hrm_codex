# Aurex HRM

Run with Node 22.19+ or 24. Install dependencies with npm ci. Run npm test and npm run build before deployment. Use npm run demo for a local-only, fictional workspace at http://127.0.0.1:4127. Local data persists in .local/demo.sqlite. Always rebuild without --demo for production.

## Implementation phases

1. Sign-in, role permissions, activity history, departments, employee responsibilities, pay packages and performance.
2. Register vendors and products before raising procurement orders. Received purchases add stock. Invoiced and paid sales, and spare parts used by completed service requests, reduce it. Register distributors and marketing campaigns. Print labels from inventory details.
3. Review linked transactions in Finance. Use manual entries for additional transactions only to avoid double counting. Check the seller details, tax data and invoice format before issuing documents. Print project quotations from the project detail panel. Link each investor to an account with the same email in Access.
4. Review the six KPI areas, change reporting periods, search records and use the bell for exceptions. Empty production dashboards populate from saved records.

## Deployment

Use npm run build and start with node server.js on managed Node hosting with MySQL. Configure DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, APP_ORIGIN (HTTPS origin), NODE_ENV=production, DIRECTOR_EMAIL and ACTIVATION_DIGEST (SHA-256 hex of a cryptographically random 32-byte token encoded as hex). Hash the encoded string. Keep the original token private. Visit the origin with /#activate= followed by the token once. No account exists until activation. Add a second trusted Director for account recovery. Share each invitation privately within 48 hours. Set up backups and verify restoration before loading business data.

Optional AI drafting requires AI_URL (HTTPS chat completions endpoint), AI_KEY and AI_MODEL in the server environment. Only enter text approved for that provider. Uploads support PDF, PNG and JPEG, up to 3 MiB each, three per save and ten per record. File signatures are checked but no malware scanning service is included. Use trusted files. Investor identity fields are limited to the final four characters.

