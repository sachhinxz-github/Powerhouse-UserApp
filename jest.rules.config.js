/**
 * Rules tests run against the Firestore emulator in a plain Node environment,
 * separate from the app/backend suites so `npm test` stays emulator-free.
 */
module.exports = {
  displayName: 'rules',
  testEnvironment: 'node',
  testMatch: ['<rootDir>/firestore.rules.test.js'],
  testTimeout: 20000,
};
