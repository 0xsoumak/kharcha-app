import { index, layout, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  route("sign-in", "routes/sign-in.tsx"),
  layout("routes/shell.tsx", [
    index("routes/overview.tsx"),
    route("transactions", "routes/transactions.tsx"),
    route("insights", "routes/insights.tsx"),
    route("budgets", "routes/budgets.tsx"),
    route("settings", "routes/settings.tsx"),
    route("settings/categories", "routes/categories.tsx"),
    // Old address; keeps bookmarks working.
    route("categories", "routes/categories-redirect.tsx"),
  ]),
] satisfies RouteConfig;
