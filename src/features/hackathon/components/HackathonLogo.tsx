import { ExternalImage } from '@/components/ui/cloudinary-image';
import { LocalImage } from '@/components/ui/local-image';

import { type HACKATHONS } from '../constants/hackathons';

interface HackathonLogoProps {
  readonly hackathon: (typeof HACKATHONS)[number];
  /** Applied to the logo image only; text logos size with their container. */
  readonly className?: string;
}

export function HackathonLogo({ hackathon, className }: HackathonLogoProps) {
  if (hackathon.isTextLogo || !hackathon.logo) {
    // Same type treatment as the hackathon's landing page title.
    return (
      <span className="inline-flex items-center gap-1.5 font-bold tracking-[-0.02em] whitespace-nowrap text-[#0D1217]">
        {hackathon.icon && (
          <LocalImage
            src={hackathon.icon}
            alt=""
            className="size-[1.15em] shrink-0"
          />
        )}
        {hackathon.label}
      </span>
    );
  }

  return (
    <ExternalImage
      src={hackathon.logo}
      alt={hackathon.label}
      className={className}
    />
  );
}
