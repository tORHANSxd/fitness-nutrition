import { Suspense } from "react";
import { TodayWorkspace } from "@/components/workspaces/TodayWorkspace";

export default function TodayPage() {
  return (
    <Suspense fallback={<section className="skeleton-page" aria-label="正在加载今日执行舱" />}>
      <TodayWorkspace />
    </Suspense>
  );
}
