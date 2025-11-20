const { spawn } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..', '..');
const backendDir = path.join(rootDir, 'backend');
const managePy = path.join(backendDir, 'manage.py');
const pythonBin = process.env.PYTHON_PATH || process.env.VIRTUAL_ENV_PYTHON || 'python3';

const backendEnv = {
  ...process.env,
  PYTHONUNBUFFERED: '1',
  DJANGO_SETTINGS_MODULE: 'server.settings',
};

// Use run_daphne.py to start ASGI server for WebSocket support
const daphnePy = path.join(backendDir, 'run_daphne.py');
const args = [daphnePy];

const backend = spawn(pythonBin, args, {
  cwd: backendDir,
  stdio: 'inherit',
  env: backendEnv,
});

backend.on('close', (code) => {
  console.log(`Django server exited with code ${code}`);
  process.exit(code ?? 0);
});

backend.on('error', (err) => {
  console.error('Failed to launch Django server:', err);
  process.exit(1);
});

const shutdownSignals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
shutdownSignals.forEach((signal) => {
  process.on(signal, () => {
    if (!backend.killed) {
      backend.kill(signal);
    }
    process.exit(0);
  });
});
