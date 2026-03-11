const https = require('https');

const keys = [
    { name: ".env", key: "AIzaSyD50MbGk0bROwmWF3FQ7GI-Ox7ohrcByRE" },
    { name: "env", key: "AIzaSyDAbGMEBZb_l8PKAeotezI6UEMkllhP0Qk" },
    { name: "System Shell", key: "AIzaSyCIjz8K8AF95SVhmeFSonwIRYmnbMahr5I" }
];

async function testKey(name, apiKey) {
    console.log(`\nTesting key from ${name}: ${apiKey.slice(0, 5)}...${apiKey.slice(-5)}`);

    const data = JSON.stringify({
        textQuery: "Pizza in London",
        languageCode: "en",
    });

    const options = {
        hostname: 'places.googleapis.com',
        port: 443,
        path: '/v1/places:searchText',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': 'places.id,places.displayName',
            'Content-Length': data.length
        }
    };

    return new Promise((resolve) => {
        const req = https.request(options, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => {
                if (res.statusCode === 200) {
                    console.log(`✅ Success! Status: ${res.statusCode}`);
                    resolve(true);
                } else {
                    console.log(`❌ Failed! Status: ${res.statusCode}`);
                    console.log(`   Response: ${body}`);
                    resolve(false);
                }
            });
        });

        req.on('error', (error) => {
            console.error(`❌ Request Error: ${error.message}`);
            resolve(false);
        });

        req.write(data);
        req.end();
    });
}

async function runTests() {
    for (const item of keys) {
        await testKey(item.name, item.key);
    }
}

runTests();
