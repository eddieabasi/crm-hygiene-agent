import { fixtureRecords } from "../src/integrations/hubspot/fixtures";

const { companies, contacts } = fixtureRecords();
console.log(`Fixture portal: ${companies.length} companies, ${contacts.length} contacts.`);
console.log("Run `npm run scan` to execute a dry-run against these records and persist it to .data/store.json.");
