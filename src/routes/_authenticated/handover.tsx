import { createFileRoute } from "@tanstack/react-router";
import { HandoverDashboard } from "@/features/handover/components/HandoverDashboard";
import { handoverHead } from "@/features/handover/routeMeta";

export const Route = createFileRoute("/_authenticated/handover")({
  head: () => handoverHead(),
  component: HandoverDashboard,
});
