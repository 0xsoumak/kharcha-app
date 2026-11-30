import type { ReactNode } from "react";

export function ComingNext({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
      <div className="rounded-[2rem] border-2 border-dashed border-edge p-8">
        <p className="label">Coming next</p>
        <p className="mt-2 max-w-prose text-lg text-muted">{children}</p>
      </div>
    </div>
  );
}
