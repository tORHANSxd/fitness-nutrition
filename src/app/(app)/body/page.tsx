import { Suspense } from "react";
import { BodyCalibrationWorkspace } from "@/components/workspaces/BodyCalibrationWorkspace";

export default function BodyPage() {
  return (
    <Suspense fallback={<section className="skeleton-page" aria-label="正在加载体测校准舱" />}>
      <BodyCalibrationWorkspace />
    </Suspense>
  );
}
