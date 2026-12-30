export default function ActiveEvent() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
      <span
        className="colosseum-live-dot inline-flex h-2 w-2 rounded-full bg-primary"
        aria-hidden="true"
      />
      <span>LIVE</span>
    </span>
  );
}
