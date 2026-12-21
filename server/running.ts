// How a downloaded copy is stopped or updated from its own page. The server ends with a code, and the starter in
// desktop.ts reads it: 0 stops Outpace, RESTART starts the version that was fetched.
export const RESTART = 75;

export interface Running {
  // Whether this page may stop and restart Outpace.
  controls: boolean;
  // The version that was fetched and is waiting for a restart.
  update: string | null;
}

const started = process.env.OUTPACE_SERVER === '1';
let update: string | null = null;
if (started) {
  process.on('message', (message) => {
    update = (message as { update: string | null }).update;
  });
}

// Only on the computer Outpace runs on. Stopped from a phone, it could not be started again from there.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function running(host: string | undefined): Running {
  const controls = started && LOCAL.test(host ?? '');
  return { controls, update: controls ? update : null };
}
