export function MobileBlock() {
  return (
    <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-8 bg-black px-8 text-center md:hidden">
      {/* Logo */}
      <div className="flex flex-col items-center gap-3">
        <span className="text-2xl font-bold uppercase tracking-[0.3em] text-white/90">
          Rover
        </span>
        <div className="h-px w-12 bg-white/15" />
      </div>

      {/* Message */}
      <div className="flex flex-col items-center gap-3 max-w-xs">
        <p className="text-sm font-semibold text-white/80">Desktop Only</p>
        <p className="text-xs text-white/40 leading-relaxed">
          Rover is designed for desktop browsers. Please revisit on a laptop or
          desktop computer for the full experience.
        </p>
      </div>

      {/* Footer hint */}
      <p className="text-[10px] text-white/20 uppercase tracking-widest">
        AI-powered DeFi co-pilot
      </p>
    </div>
  );
}
