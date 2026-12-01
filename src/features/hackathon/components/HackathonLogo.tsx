import { ExternalImage } from '@/components/ui/cloudinary-image';
import { LocalImage } from '@/components/ui/local-image';

import { type HACKATHONS } from '../constants/hackathons';

interface HackathonLogoProps {
  readonly hackathon: (typeof HACKATHONS)[number];
  readonly className?: string;
}

export function HackathonLogo({ hackathon, className }: HackathonLogoProps) {
  const Image = hackathon.isLocalLogo ? LocalImage : ExternalImage;

  return (
    <Image src={hackathon.logo} alt={hackathon.label} className={className} />
  );
}
