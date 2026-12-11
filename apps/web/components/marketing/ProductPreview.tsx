import { FileText, ExternalLink } from 'lucide-react';

function Cite({ n, active = false }: { n: number; active?: boolean }) {
  return (
    <span
      className={
        active
          ? 'mx-0.5 inline-flex h-[1.125rem] min-w-[1.125rem] -translate-y-px items-center justify-center rounded-[5px] bg-indigo-600 px-1 align-middle text-[0.625rem] font-semibold text-white'
          : 'mx-0.5 inline-flex h-[1.125rem] min-w-[1.125rem] -translate-y-px items-center justify-center rounded-[5px] bg-indigo-50 px-1 align-middle text-[0.625rem] font-semibold text-indigo-700 ring-1 ring-indigo-200 ring-inset dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30'
      }
    >
      {n}
    </span>
  );
}

/** Static, decorative mock of the workspace for the landing page. */
export function ProductPreview() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-5xl select-none">
      <div className="absolute -inset-x-10 -top-10 -bottom-6 -z-10 rounded-[2.5rem] bg-linear-to-b from-indigo-500/10 via-violet-500/5 to-transparent blur-2xl" />
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl shadow-zinc-950/10 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/40">
        <div className="flex items-center gap-1.5 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <span className="size-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700" />
          <span className="size-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700" />
          <span className="size-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700" />
          <span className="ml-3 text-xs text-zinc-400">DocChat</span>
        </div>
        <div className="grid md:grid-cols-[1fr_19rem]">
          <div className="space-y-5 p-5 sm:p-7">
            <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-sm text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100">
              How much does the Team plan cost per seat, and what is the storage limit?
            </div>
            <div className="space-y-3 text-sm leading-6 text-zinc-700 dark:text-zinc-300">
              <p>
                The Team plan costs <strong className="font-semibold text-zinc-900 dark:text-zinc-50">$12 per seat per month</strong> when
                billed annually<Cite n={1} active />, with a storage limit of 1 TB shared across the workspace<Cite n={2} />.
              </p>
              <div className="overflow-hidden rounded-lg border border-zinc-200 text-xs dark:border-zinc-800">
                <table className="w-full text-left">
                  <thead className="bg-zinc-50 text-zinc-900 dark:bg-zinc-800/60 dark:text-zinc-100">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Plan</th>
                      <th className="px-3 py-2 font-semibold">Price / seat</th>
                      <th className="px-3 py-2 font-semibold">Storage</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    <tr className="border-t border-zinc-100 dark:border-zinc-800">
                      <td className="px-3 py-2">Starter</td>
                      <td className="px-3 py-2">$6</td>
                      <td className="px-3 py-2">100 GB</td>
                    </tr>
                    <tr className="border-t border-zinc-100 bg-indigo-50/50 dark:border-zinc-800 dark:bg-indigo-500/5">
                      <td className="px-3 py-2 font-medium text-zinc-900 dark:text-zinc-100">Team</td>
                      <td className="px-3 py-2">$12</td>
                      <td className="px-3 py-2">1 TB</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-zinc-500">
                <span className="font-medium text-zinc-600 dark:text-zinc-400">Sources</span>
                <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-1.5 py-0.5 dark:border-zinc-800">
                  <Cite n={1} /> Pricing 2025.pdf, p. 4
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-1.5 py-0.5 dark:border-zinc-800">
                  <Cite n={2} /> Pricing 2025.pdf, p. 6
                </span>
              </div>
            </div>
          </div>
          <div className="hidden border-l border-zinc-100 bg-zinc-50/60 p-5 md:block dark:border-zinc-800 dark:bg-zinc-950/40">
            <p className="text-[0.6875rem] font-semibold tracking-wide text-zinc-400 uppercase">Source 1</p>
            <div className="mt-3 flex items-start gap-2.5">
              <span className="mt-0.5 inline-flex size-7 items-center justify-center rounded-md bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400">
                <FileText className="size-3.5" />
              </span>
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Pricing 2025.pdf</p>
                <p className="text-xs text-zinc-500">Version 3 · Page 4</p>
              </div>
            </div>
            <p className="mt-4 text-xs font-medium text-zinc-500">2. Plans and billing</p>
            <div className="mt-2 rounded-lg border border-zinc-200 bg-white p-3 text-xs leading-5 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              All plans are billed per active seat.{' '}
              <mark className="rounded-sm bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-400/25">
                The Team plan is $12 per seat per month on annual billing
              </mark>{' '}
              or $15 on monthly billing. Seats can be added at any time.
            </div>
            <p className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              Open original at page 4 <ExternalLink className="size-3" />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
