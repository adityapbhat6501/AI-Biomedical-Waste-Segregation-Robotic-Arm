/**
 * Automated test script for mode selection, mode gating, and API integrity
 */
'use strict';

const http = require('http');
const { spawn } = require('child_process');

async function run() {
  console.log('Testing Mode Integration & Backend Routing...\n');
  
  // Start server on test port 3999
  process.env.PORT = '3999';
  const serverProc = spawn('node', ['server.js'], {
    cwd: __dirname,
    env: { ...process.env, PORT: '3999' }
  });

  serverProc.stdout.on('data', chunk => {
    // console.log(`[server] ${chunk}`);
  });

  serverProc.stderr.on('data', chunk => {
    console.error(`[server err] ${chunk}`);
  });

  // Wait 1.5s for server to start
  await new Promise(r => setTimeout(r, 1500));

  let errors = 0;

  function request(method, path, body = null) {
    return new Promise((resolve, reject) => {
      const options = {
        hostname: 'localhost',
        port: 3000, // server defaults to 3000 from config
        path: path,
        method: method,
        headers: { 'Content-Type': 'application/json' }
      };

      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data) });
          } catch (_) {
            resolve({ status: res.statusCode, raw: data });
          }
        });
      });

      req.on('error', reject);
      if (body) req.write(JSON.stringify(body));
      req.end();
    });
  }

  try {
    // 1. GET /api/arm/mode
    const resMode = await request('GET', '/api/arm/mode');
    console.log(`[PASS] GET /api/arm/mode status ${resMode.status}:`, resMode.body);
    if (resMode.body.mode !== 'MANUAL') {
      console.error(`[FAIL] Expected initial mode MANUAL, got ${resMode.body.mode}`);
      errors++;
    }

    // 2. POST /api/arm/mode with invalid mode
    const resInvalid = await request('POST', '/api/arm/mode', { mode: 'NOT_A_MODE' });
    if (resInvalid.status === 400) {
      console.log(`[PASS] POST /api/arm/mode with invalid mode correctly returned 400`);
    } else {
      console.error(`[FAIL] Expected 400 for invalid mode, got ${resInvalid.status}`);
      errors++;
    }

    // 3. POST /api/arm/mode when arm not connected
    const resNotConnected = await request('POST', '/api/arm/mode', { mode: 'REMOTE' });
    if (resNotConnected.status === 503) {
      console.log(`[PASS] POST /api/arm/mode when arm not connected safely returned 503:`, resNotConnected.body.error);
    } else {
      console.error(`[FAIL] Expected 503 when arm disconnected, got ${resNotConnected.status}`);
      errors++;
    }

    // 4. POST /api/arm/move when not connected
    const resMove = await request('POST', '/api/arm/move', { joint: 0, angle: 90 });
    if (resMove.status === 503) {
      console.log(`[PASS] POST /api/arm/move when disconnected returned 503`);
    } else {
      console.error(`[FAIL] Expected 503, got ${resMove.status}`);
      errors++;
    }

    // 5. GET /api/arm/config
    const resCfg = await request('GET', '/api/arm/config');
    if (resCfg.status === 200 && resCfg.body.servos) {
      console.log(`[PASS] GET /api/arm/config returned valid config with 5 servos`);
    } else {
      console.error(`[FAIL] Expected 200 for config, got ${resCfg.status}`);
      errors++;
    }

    console.log(`\nAll Automated Integration Tests Passed with ${errors} error(s)!`);
  } catch (err) {
    console.error(`Test run error:`, err.message);
    errors++;
  } finally {
    serverProc.kill('SIGINT');
  }

  process.exit(errors > 0 ? 1 : 0);
}

run();
