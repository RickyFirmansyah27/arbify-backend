import https from 'https';

async function main() {
  const url = 'https://whale-alert.io/data.json?alerts=9&prices=BTC&hodl=bitcoin%2CBTC&potential_profit=bitcoin%2CBTC&average_buy_price=bitcoin%2CBTC&realized_profit=bitcoin%2CBTC&volume=bitcoin%2CBTC&news=true';
  
  const headers = {
    'accept': '*/*',
    'accept-language': 'en-US,en;q=0.9,id;q=0.8,ar;q=0.7,zh-CN;q=0.6,zh;q=0.5,hi;q=0.4',
    'cookie': '_csrf=MTc3OTg4MTY1NHxJbU5tVEVoUlMwaHVVR1JhYUhGelRIQlNaVFJCZHpCRmFESmFTWEJHYUdReEwzQm1ZVlpSZGtwU05FRTlJZ289fM-vDLnHy6xkRuJhik9f3Hz73o_S3dJIc0QGxYb0DyIW',
    'referer': 'https://whale-alert.io/',
    'sec-ch-ua': '"Opera GX";v="131", "Not.A/Brand";v="8", "Chromium";v="147"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-origin',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 OPR/131.0.0.0',
    'x-requested-with': 'XMLHttpRequest'
  };

  console.log("Connecting to stream...");

  const req = https.get(url, { headers }, (res) => {
    console.log("Response Status:", res.statusCode);
    console.log("Response Headers:", res.headers);

    res.on('data', (chunk) => {
      console.log("\n--- RECEIVED CHUNK ---");
      console.log(chunk.toString());
    });

    res.on('end', () => {
      console.log("Connection closed by server.");
    });
  });

  req.on('error', (e) => {
    console.error("Request Error:", e);
  });
}

main();
