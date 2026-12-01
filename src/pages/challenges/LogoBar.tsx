import { useRef, useState } from 'react';
import { fileToDataUrl } from '../../ui/imageFile';
import { LOGO_KINDS, pickLogo, type ChallengeLogos, type LogoImage, type LogoKind } from '../../repo/challengeLogos';

const SIDE: Record<LogoKind, number> = { large: 1200, wide: 600, square: 400 };

/** The challenge's large logo at the top of its page. While editing, the three logo shapes can each be uploaded or removed. */
export default function LogoBar({ logos, editing, onSet }: { logos: ChallengeLogos | undefined; editing: boolean; onSet?(kind: LogoKind, image: LogoImage | null): void }) {
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<Partial<Record<LogoKind, HTMLInputElement | null>>>({});
  const big = pickLogo(logos, 'large');
  const pick = async (kind: LogoKind, file: File | undefined) => {
    if (!file || !onSet) return;
    try { setError(null); onSet(kind, await fileToDataUrl(file, SIDE[kind])); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <>
      {big && !editing && <img className="chlogo big" src={big} alt="" />}
      {editing && onSet && (
        <div className="bcard logoedit" aria-label="Challenge logos">
          <span className="lbl2">Logos</span>
          <div className="logoslots">
            {LOGO_KINDS.map(({ kind, label, about }) => (
              <div key={kind} className="logoslot">
                <div className={`logoprev ${kind}`}>{logos?.[kind] ? <img src={logos[kind]!} alt={label} /> : <span className="muted small">None</span>}</div>
                <b>{label}</b><span className="muted small">{about}</span>
                <input ref={(el) => { refs.current[kind] = el; }} type="file" accept="image/*" hidden aria-label={`Upload ${label.toLowerCase()}`} onChange={(e) => { void pick(kind, e.target.files?.[0]); e.target.value = ''; }} />
                <span className="inline">
                  <button type="button" className="mini" onClick={() => refs.current[kind]?.click()}>{logos?.[kind] ? 'Replace' : 'Upload'}</button>
                  {logos?.[kind] && <button type="button" className="quiet" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => onSet(kind, null)}>Remove</button>}
                </span>
              </div>
            ))}
          </div>
          {error && <span className="warn small" role="alert">{error}</span>}
        </div>
      )}
    </>
  );
}
