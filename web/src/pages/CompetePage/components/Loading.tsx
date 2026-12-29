export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading problem"
      className="flex h-[calc(100dvh-8rem)] items-center justify-center"
    >
      <div
        className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent"
        aria-hidden="true"
      />
      <span className="sr-only">Loading problem…</span>
    </div>
  );
}
