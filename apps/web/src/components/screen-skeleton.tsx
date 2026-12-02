import { Skeleton } from "@margem/ui";
import { messages } from "../messages/pt-br";

export function ScreenSkeleton() {
  return (
    <>
      <p role="status" className="sr-only">
        {messages.common.loading}
      </p>
      <div aria-busy="true" className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-5 w-96 max-w-full" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(17.5rem,1fr))] gap-5">
          <Skeleton className="h-40 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-lg" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      </div>
    </>
  );
}
