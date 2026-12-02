// Runs automatically before "npm run build:store" / "npm run dist:store".
// Stops the Store build while the Partner Center identity is still a placeholder.
const pkg = require('../package.json');
const appx = (pkg.build && pkg.build.appx) || {};
const missing = ['identityName', 'publisher', 'publisherDisplayName']
  .filter((k) => !appx[k] || String(appx[k]).includes('REPLACE_WITH'));
if (missing.length) {
  console.error('\n✖ Microsoft Store build stopped: fill these in package.json → build.appx');
  for (const k of missing) console.error('   - ' + k);
  console.error('  Copy them from Partner Center → your app → Product management → Product identity.');
  console.error('  (Use "npm run build" for the normal portable + installer build.)\n');
  process.exit(1);
}
if (!/^CN=/.test(appx.publisher)) {
  console.error('\n✖ build.appx.publisher must start with "CN=" – copy it exactly from Partner Center (e.g. CN=1A2B3C4D-…).\n');
  process.exit(1);
}
console.log('✔ Store identity: ' + appx.identityName + ' / ' + appx.publisher + ' / ' + appx.publisherDisplayName);
console.log('  These must match Partner Center → Product identity exactly, or the Store upload is rejected.');
