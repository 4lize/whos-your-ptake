/**
 * Wireframe 013/024/014: the vertical 0–100 karma bar. A grey "100" bubble at the top, a yellow
 * "50" bubble with a tick (first hint), and the current score in blue at the fill line.
 * Scores above 100 fill the bar; the label still shows the real number.
 */
export function ScoreBar({ score, label, height = 340 }: { score: number; label: string; height?: number }) {
  const pct = Math.max(0, Math.min(score, 100));
  const showValue = score !== 50 && score < 100;
  // Next to the 50 / 100 bubbles the number moves to the right of the track so they never overlap.
  const crowded = Math.abs(score - 50) < 8 || score > 92;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${score}`}
      className="relative w-[64px] shrink-0"
      style={{ height }}
    >
      {/* track */}
      <div className="absolute bottom-0 left-[32px] top-0 w-[28px] overflow-hidden rounded-full border border-[#d6d6d6] bg-[#e4e4e4]">
        <div className="absolute inset-x-0 bottom-0 bg-[#ffdd4a]" style={{ height: `${pct}%` }} />
        {/* the 50 tick */}
        <div className="absolute inset-x-0 h-px bg-ink/70" style={{ bottom: "50%" }} />
        {showValue ? <div className="absolute inset-x-0 h-0.5 bg-brand/70" style={{ bottom: `${pct}%` }} /> : null}
      </div>
      <Bubble at={100} className="bg-[#dcdcdc] text-ink">100</Bubble>
      <Bubble at={50} className="bg-[#ffdd4a] text-ink">50</Bubble>
      {showValue ? (
        <span
          className={`absolute w-[28px] text-center text-[13px] font-bold text-brand tabular-nums ${crowded ? "left-[62px]" : "left-0"}`}
          style={{ bottom: `calc(${pct}% - 9px)` }}
          aria-hidden="true"
        >
          {score}
        </span>
      ) : null}
    </div>
  );
}

function Bubble({ at, className, children }: { at: number; className: string; children: string }) {
  // 100 sits inside the top end of the track; 50 sits on the tick.
  const bottom = at === 100 ? "calc(100% - 26px)" : "calc(50% - 13px)";
  return (
    <span
      aria-hidden="true"
      className={`absolute left-0 flex size-[26px] items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${className}`}
      style={{ bottom }}
    >
      {children}
    </span>
  );
}
