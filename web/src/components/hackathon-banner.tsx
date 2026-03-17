export function HackathonBanner() {
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-100 pointer-events-none select-none">
      <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-950/60 backdrop-blur-md border border-amber-500/20 whitespace-nowrap">
        <span className="text-amber-400/80 text-[10px]">⚠</span>
        <p className="text-[11px] text-amber-200/60 tracking-wide">
          <span className="font-semibold text-amber-300/75">Hackathon Preview</span>
          {" "}— App is under active development. Avoid using large amounts.
        </p>
      </div>
    </div>
  );
}
