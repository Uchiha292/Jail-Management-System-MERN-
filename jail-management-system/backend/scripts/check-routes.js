// Loads every route file (and through it, every controller and model it uses)
// without starting the server or connecting to MongoDB. Fails if any require()
// throws, e.g. a route pointing at a controller file that doesn't exist.
//
// Run locally with: npm run check:routes
const fs = require("fs");
const path = require("path");

const routesDir = path.join(__dirname, "..", "routes");
const files = fs.readdirSync(routesDir).filter((f) => f.endsWith(".js"));

let failed = 0;
for (const file of files) {
  try {
    require(path.join(routesDir, file));
    console.log(`ok    routes/${file}`);
  } catch (err) {
    failed++;
    console.error(`FAIL  routes/${file}: ${err.message.split("\n")[0]}`);
  }
}

console.log(`\n${files.length - failed}/${files.length} route files loaded.`);
process.exit(failed > 0 ? 1 : 0);
