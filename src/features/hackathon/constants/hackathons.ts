export const HACKATHONS: {
  label: string;
  slug: string;
  /** Cloudinary asset path for the hackathon's logo image. */
  logo?: string;
  /**
   * Render the label as text instead of a logo image, so it inherits the
   * size, weight and colour of the nav item or tab it sits in.
   */
  isTextLogo?: boolean;
}[] = [
  {
    label: 'Long Tail',
    slug: 'long-tail',
    isTextLogo: true,
  },
];
