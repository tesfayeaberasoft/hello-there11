import { t } from "@/i18n";

export function handoverHead() {
  const title = `${t.handover.dashboard} — ${t.appShort}`;
  const description = t.handover.description;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
