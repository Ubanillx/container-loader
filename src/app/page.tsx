import { Suspense } from "react";
import { ContainerLoaderApp } from "@/components/app/ContainerLoaderApp";

export default function Page() {
  return (
    <Suspense>
      <ContainerLoaderApp />
    </Suspense>
  );
}
