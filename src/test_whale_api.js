import axios from 'axios';
import dns from 'dns';

// Force Node.js to resolve IPv4 first
dns.setDefaultResultOrder('ipv4first');

async function testUrl(name, url) {
  console.log(`Fetching ${name} (${url})...`);
  try {
    const response = await axios.get(url, {
      headers: {
        'Accept': '*/*',
        'Referer': 'https://whale-alert.io/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36'
      },
      timeout: 10000
    });
    console.log(`${name} SUCCESS! Status:`, response.status);
    if (response.data && response.data.alerts) {
      console.log("Alerts count:", response.data.alerts.length);
    }
  } catch (err) {
    console.log(`${name} FAILED! Code: ${err.code}, Msg: ${err.message}`);
  }
}

async function main() {
  await testUrl("Binance Ping", "https://api.binance.com/api/v3/ping");
  await testUrl("ExchangeRate", "https://open.er-api.com/v6/latest/USD");
  await testUrl("WhaleAlert", "https://whale-alert.io/data.json?alerts=9&prices=BTC");
  process.exit(0);
}

main();
