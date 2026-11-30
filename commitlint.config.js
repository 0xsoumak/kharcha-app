export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [
      1,
      "always",
      [
        "api",
        "web",
        "mobile",
        "shared",
        "api-client",
        "charts",
        "db",
        "config",
        "scripts",
        "ci",
        "deps",
      ],
    ],
  },
};
