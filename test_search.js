const fetch = require('node-fetch');

async function run() {
  const payload = {
    city: "Berlin",
    keyword: "gym",
    deepSearch: true,
    source: "default"
  };

  // We don't have a valid session to call the dashboard API directly via curl easily, 
  // so we will write a script to call the internal action function or check the DB cache.
}
run();
