import { spawn } from 'node:child_process';

// npm run dev: the API and Vite together, and both stop when either does.
const children = [spawn('node', ['server/index.ts'], { stdio: 'inherit' }), spawn('npx', ['vite', '--port', '5317', '--strictPort'], { stdio: 'inherit' })];
const stop = () => children.forEach((c) => c.kill());
children.forEach((c) => c.on('exit', stop));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
