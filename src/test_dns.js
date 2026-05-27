import dns from 'dns/promises';

async function testDns(domain) {
  try {
    const addresses = await dns.resolve(domain);
    console.log(`DNS resolve for ${domain}:`, addresses);
    const lookup = await dns.lookup(domain, { all: true });
    console.log(`DNS lookup for ${domain}:`, lookup);
  } catch (err) {
    console.log(`DNS failed for ${domain}:`, err.message);
  }
}

async function main() {
  await testDns("api.binance.com");
  await testDns("open.er-api.com");
  await testDns("whale-alert.io");
  process.exit(0);
}

main();
