import { TRIM, type Spine } from "./spine";

/** The trim of a spine lying on its side, head to the left. `down`: of a board standing up, where the bands run on from the spine. */
export function SpineTrim({ spine: s, down = false }: { spine: Spine; down?: boolean }) {
  return (
    <>
      {TRIM[s.trim].map(([from, to]) => {
        const [at, size] = [`${from * 100}%`, `${(to - from) * 100}%`];
        return <span key={from} aria-hidden className={`absolute ${down ? "inset-x-0" : "inset-y-0"}`} style={{ background: s.accent, ...(down ? { top: at, height: size } : { left: at, width: size }) }} />;
      })}
      {s.trim === 3 && !down && <span aria-hidden className="absolute inset-x-0 inset-y-[9%] border-y-2" style={{ borderColor: s.accent }} />}
    </>
  );
}
