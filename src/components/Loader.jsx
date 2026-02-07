import { useEffect, useState } from "react";

export default function Loader({ onFinish }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          clearInterval(interval);
          setTimeout(onFinish, 600);
          return 100;
        }
        return p + Math.max(1, Math.round((100 - p) * 0.04));
      });
    }, 40);

    return () => clearInterval(interval);
  }, [onFinish]);

  return (
    <div className="loader-root fixed inset-0 flex items-center justify-center z-50">
      <div className="scanlines" />

      <div className="relative z-10 w-[420px] max-w-[92%]">
        <div className="mb-6 text-sm tracking-[0.24em] text-[var(--accent)] font-orbitron">
          SYSTEM INITIALIZING
        </div>

        <div className="relative h-3 w-full rounded overflow-hidden border" style={{ borderColor: 'rgba(76,201,240,0.35)' }}>
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${progress}%`,
              background:
                "repeating-linear-gradient(90deg, rgba(76,201,240,0.95) 0 6px, rgba(76,201,240,0.15) 6px 12px)",
              boxShadow: "0 0 20px rgba(76,201,240,0.45)",
            }}
          />
        </div>

        <div className="mt-4 text-xs tracking-widest opacity-70 font-spacegrotesk">
          RENDER PIPELINE · {progress}%
        </div>
      </div>
    </div>
  );
}
