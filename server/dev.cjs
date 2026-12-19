const { spawn } = require('node:child_process');
const { networkInterfaces } = require('node:os');
const { createGameServer } = require('./index.cjs');

const api = createGameServer();
api.on('error', error => {
  console.error('Unable to start the local game API:', error.message);
  process.exitCode = 1;
});
api.listen(3001, '127.0.0.1', () => {
  const addresses = Object.values(networkInterfaces()).flat().filter(address => address.family === 'IPv4' && !address.internal);
  const webPort = process.env.PORT || 3000;
  for (const { address } of addresses) console.log(`Same Wi-Fi phones: http://${address}:${webPort}`);
  const web = spawn(process.execPath, [require.resolve('react-scripts/bin/react-scripts.js'), 'start'], { stdio: 'inherit', env: process.env });
  const stop = signal => {
    web.kill(signal);
    api.close();
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
  web.once('exit', code => {
    api.close();
    process.exitCode = code || 0;
  });
});
