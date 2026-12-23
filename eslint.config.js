// @ts-check
const eslint = require("@eslint/js");
const { defineConfig } = require("eslint/config");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");

// src/app/cave is a game in a box: its rules and rooms know nothing about Angular or the rest of the site
const CAVE_OUTSIDE = [
  { regex: "^(@angular/|rxjs)", message: "The cave's engine and world are plain TypeScript. Use site-link.ts or the component." },
  {
    regex: "^src/app/(?!shared/(dice/dice|helpers/text)$)|(site-link|cave\\.component)$",
    message: "The cave's engine and world don't reach into the site. Go through site-link.ts."
  }
];

module.exports = defineConfig([
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ]
    },
  },
  {
    files: ["src/app/cave/world/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: CAVE_OUTSIDE }] },
  },
  {
    files: ["src/app/cave/engine/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [...CAVE_OUTSIDE, { regex: "(^|/)world(/|$)", message: "The engine works for any world, so it can't import this one." }] },
      ],
    },
  },
  {
    files: ["src/app/**/*.ts"],
    ignores: ["src/app/cave/**", "src/app/error/not-found/**", "**/*.spec.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ regex: "(^|/)cave(/|$)", message: "Only the 404 page loads the cave, so it stays out of the main bundle." }] },
      ],
    },
  },
  {
    // test fixtures build partial objects; leaflet.d.ts is a stand-in for @types/leaflet
    files: ["**/*.spec.ts", "src/leaflet.d.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
    ],
    rules: {},
  }
]);
