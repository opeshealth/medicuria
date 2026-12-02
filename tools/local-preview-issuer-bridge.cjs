// Local synthetic preview only. Preserve end-to-end TLS; forward loopback:443 to the existing issuer.
const net = require('node:net');
net.createServer(client => {
  const upstream = net.connect({host: 'medicuria-local-oidc-issuer-1', port: 443});
  client.setTimeout(120000, () => client.destroy());
  upstream.setTimeout(120000, () => upstream.destroy());
  client.on('error', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
  client.on('close', () => upstream.destroy());
  upstream.on('close', () => client.destroy());
  client.pipe(upstream).pipe(client);
}).listen(8444, '0.0.0.0');
