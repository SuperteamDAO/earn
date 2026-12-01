export const HACKATHONS: {
  label: string;
  slug: string;
  /** Cloudinary asset path for the hackathon's logo image. */
  logo?: string;
  /**
   * Render the label as text instead of a logo image, so it sits on the
   * same baseline and size as the nav item or tab around it.
   */
  isTextLogo?: boolean;
  /** Square mark shown before a text logo, served from `public/`. */
  icon?: string;
}[] = [
  {
    label: 'Long Tail',
    slug: 'long-tail',
    isTextLogo: true,
    icon: '/assets/hackathon/long-tail/coingecko-mark.svg',
  },
];
