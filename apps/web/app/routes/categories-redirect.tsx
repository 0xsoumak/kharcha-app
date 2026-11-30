import { redirect } from "react-router";

/** Categories moved under Settings. */
export function clientLoader() {
  throw redirect("/settings/categories");
}

export default function CategoriesRedirect() {
  return null;
}
