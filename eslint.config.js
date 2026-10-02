// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "backend/node_modules/*"],
  },
  {
    // Test files, in both the app and the backend, run under Jest.
    files: [
      "**/*.test.{js,ts,tsx}",
      "src/services/__mocks__/**",
      "firestore.rules.test.js",
      "jest.config.js",
      "jest.rules.config.js",
    ],
    languageOptions: {
      globals: {
        describe: "readonly",
        it: "readonly",
        test: "readonly",
        expect: "readonly",
        beforeAll: "readonly",
        afterAll: "readonly",
        beforeEach: "readonly",
        afterEach: "readonly",
        jest: "readonly",
        require: "readonly",
        module: "writable",
        process: "readonly",
        __dirname: "readonly",
        Buffer: "readonly",
        console: "readonly",
      },
    },
  },
  {
    // The Express backend and the seed script are plain Node, not React Native:
    // they legitimately use __dirname, Buffer, process.env destructuring, etc.
    files: ["backend/**/*.js", "scripts/**/*.{js,mjs}"],
    languageOptions: {
      globals: {
        __dirname: "readonly",
        Buffer: "readonly",
        console: "readonly",
        fetch: "readonly",
        module: "writable",
        process: "readonly",
        require: "readonly",
        setInterval: "readonly",
        AbortSignal: "readonly",
      },
    },
    rules: {
      "expo/no-env-var-destructuring": "off",
      "expo/no-dynamic-env-var": "off",
    },
  },
]);
