// Metro in the pnpm monorepo. Expo already watches the workspace root and
// follows workspace symlinks; this adds one rule: React, React Native and
// React Query always resolve from this app. The shared packages carry their own
// dev copies (the web's React), and a second React breaks hooks at runtime.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const SINGLETONS = ["react", "react-native", "@tanstack/react-query"];
const isSingleton = (name) => SINGLETONS.some((s) => name === s || name.startsWith(`${s}/`));

const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const ctx = isSingleton(moduleName)
    ? { ...context, originModulePath: path.join(__dirname, "package.json") }
    : context;
  return (resolveRequest ?? context.resolveRequest)(ctx, moduleName, platform);
};

module.exports = config;
