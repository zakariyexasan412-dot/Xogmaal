const localtunnel = require('localtunnel');

async function startTunnel() {
  console.log('Starting localtunnel...');
  try {
    const tunnel = await localtunnel({ port: 3000 });
    console.log('your url is:', tunnel.url);

    tunnel.on('close', () => {
      console.log('Tunnel closed. Reconnecting in 5 seconds...');
      setTimeout(startTunnel, 5000);
    });

    tunnel.on('error', (err) => {
      console.error('Tunnel error:', err);
      tunnel.close();
    });
  } catch (err) {
    console.error('Error starting tunnel:', err);
    setTimeout(startTunnel, 5000);
  }
}

startTunnel();
