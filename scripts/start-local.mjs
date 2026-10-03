/**
 * Starts Expo in local connected mode: the app talks to the Firebase
 * emulators on this PC (see src/services/emulator.ts) instead of production.
 *
 *   npm run start:local              (any extra args go to `expo start`)
 *   npm run start:local -- --port 8082
 *
 * Run `npm run emulators` and `npm run seed:local` first.
 */
import { spawn } from 'node:child_process';

const env = { ...process.env, EXPO_PUBLIC_FIREBASE_EMULATOR: process.env.EXPO_PUBLIC_FIREBASE_EMULATOR || 'auto' };
console.log(`Local connected mode: Firebase emulators at "${env.EXPO_PUBLIC_FIREBASE_EMULATOR}".`);

const child = spawn('npx', ['expo', 'start', ...process.argv.slice(2)], { stdio: 'inherit', shell: true, env });
child.on('exit', code => process.exit(code ?? 0));
