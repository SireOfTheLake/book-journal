import { pickLogo, type ChallengeLogos, type LogoKind } from '../repo/challengeLogos';

/** A challenge's logo in the shape a place asks for (falling back to the closest shape it has). Nothing is drawn when it has none. */
export default function ChallengeLogo({ logos, want, className = '' }: { logos: ChallengeLogos | undefined; want: LogoKind; className?: string }) {
  const src = pickLogo(logos, want);
  return src ? <img className={`chlogo ${want} ${className}`.trim()} src={src} alt="" /> : null;
}
