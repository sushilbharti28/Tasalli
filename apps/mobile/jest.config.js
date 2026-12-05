/** @type {import('jest').Config} */
const shared = {
  setupFiles: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
module.exports = {
  projects: [
    // The phone app (every test outside __tests__/web).
    {
      ...shared,
      displayName: 'android',
      preset: 'jest-expo/android',
      testPathIgnorePatterns: ['/node_modules/', '<rootDir>/__tests__/web/'],
    },
    // Website (founder 5 Dec 2026, web phase 1): the same code on react-native-web with the .web.tsx files.
    {
      ...shared,
      displayName: 'web',
      preset: 'jest-expo/web',
      testMatch: ['<rootDir>/__tests__/web/**/*.test.ts?(x)'],
    },
  ],
};
