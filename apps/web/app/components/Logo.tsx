/**
 * The app mark beside the "kharcha." wordmark. The mark is the icon's "K." on a
 * raised tile (visible on the page background), and its dot follows the accent.
 */
export function Logo() {
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 place-items-center rounded-xl bg-raised ring-1 ring-line"
      >
        <span className="text-[1.6rem] leading-none font-extrabold tracking-tight">
          K<span className="text-accent">.</span>
        </span>
      </span>
      <span className="text-3xl font-extrabold tracking-tight">
        kharcha<span className="text-accent">.</span>
      </span>
    </span>
  );
}
