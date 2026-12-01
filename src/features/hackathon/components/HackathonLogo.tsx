import { ExternalImage } from '@/components/ui/cloudinary-image';

import { type HACKATHONS } from '../constants/hackathons';

interface HackathonLogoProps {
  readonly hackathon: (typeof HACKATHONS)[number];
  /** Applied to the logo image only; text logos size with their container. */
  readonly className?: string;
}

export function HackathonLogo({ hackathon, className }: HackathonLogoProps) {
  if (hackathon.isTextLogo || !hackathon.logo) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-[#4BCC00]"
        />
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
