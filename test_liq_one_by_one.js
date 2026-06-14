import WebSocket from 'ws';

const url = 'wss://stream.bytick.com/v5/public/linear';
const ws = new WebSocket(url);

ws.on('open', () => {
  console.log('Connected successfully!');
  const subMessage = {
    op: 'subscribe',
    req_id: `test-liq-shib1000`,
    args: [`allLiquidation.SHIB1000USDT`]
  };
  ws.send(JSON.stringify(subMessage));
});

ws.on('message', (message) => {
  const payload = JSON.parse(message.toString());
  if (payload.op === 'subscribe') {
    console.log(`Sub result: ${payload.success ? 'Success' : 'Failed'} | Msg: ${payload.ret_msg || ''}`);
    ws.close();
    process.exit(0);
  }
});
