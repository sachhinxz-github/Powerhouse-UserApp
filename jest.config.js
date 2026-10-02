/**
 * Two projects, because the app and the backend need different runtimes:
 * the Expo app must go through the RN transform, the Express backend is
 * plain Node and would break under it.
 */
module.exports = {
  projects: [
    {
      displayName: 'app',
      preset: 'jest-expo',
      testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
      moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        // The app's Firestore handle needs real credentials and a network;
        // pure logic under test never touches it.
        // Matches the request string ('./firebaseConfig'), not a resolved path.
        'firebaseConfig$': '<rootDir>/src/services/__mocks__/firebaseConfig.ts',
        // The real package is ESM that the RN transform leaves alone.
        '^firebase/firestore$': '<rootDir>/src/services/__mocks__/firebase-firestore.ts',
      },
    },
    {
      displayName: 'backend',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/backend/**/*.test.js'],
    },
  ],
};
