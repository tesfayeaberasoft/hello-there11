import { createFileRoute } from "@tanstack/react-router";
import { DepartmentDirectory } from "@/components/organization/DepartmentDirectory";

export const Route = createFileRoute("/$schoolSlug/_authed/departments")({
  head: () => ({
    meta: [
      { title: "መምሪያዎች — የሰንበት ትምህርት ቤት አስተዳደር" },
      { name: "description", content: "መምሪያዎችና አባላት" },
      { property: "og:title", content: "መምሪያዎች — የሰንበት ትምህርት ቤት አስተዳደር" },
      { property: "og:description", content: "መምሪያዎችና አባላት" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DepartmentDirectory,
});
