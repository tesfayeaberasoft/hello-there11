import { createFileRoute } from "@tanstack/react-router";
import { DepartmentDirectory } from "@/components/organization/DepartmentDirectory";

export const Route = createFileRoute("/_authenticated/departments")({
  head: () => ({
    meta: [
      { title: "መምሪያዎች — ቅዱስ ሚካአል ሰንበት ትምህርት ቤት" },
      { name: "description", content: "መምሪያዎችና አባላት" },
      { property: "og:title", content: "መምሪያዎች — ቅዱስ ሚካአል ሰንበት ትምህርት ቤት" },
      { property: "og:description", content: "መምሪያዎችና አባላት" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DepartmentDirectory,
});
