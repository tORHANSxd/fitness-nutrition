import { Suspense } from "react";
import { ToolsCycleWorkspace } from "@/components/workspaces/ToolsCycleWorkspace";

export default function ToolsPage() {
  return (
    <Suspense fallback={<section className="skeleton-page" aria-label="正在加载排期与工具" />}>
      <ToolsCycleWorkspace />
    </Suspense>
  );
}
