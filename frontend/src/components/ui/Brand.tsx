export function Brand() {
  return (
    <span className="inline-flex items-center gap-2.5 text-xl font-bold">
      <svg aria-hidden="true" viewBox="0 0 36 36" className="size-9 shrink-0">
        <rect width="36" height="36" rx="10" className="fill-brand-600" />
        <g fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21.5 8.6A10 10 0 1 0 28 18" />
          <path d="m13.5 17.5 4 4L28 10" />
        </g>
      </svg>
      OLMS
    </span>
  );
}
