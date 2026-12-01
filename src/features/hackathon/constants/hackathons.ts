export const HACKATHONS: {
  label: string;
  slug: string;
  /** Cloudinary asset path, or a `/`-rooted path served from `public/`. */
  logo: string;
  /** Set when `logo` is served from `public/` rather than Cloudinary. */
  isLocalLogo?: boolean;
}[] = [
  {
    label: 'Long Tail',
    slug: 'long-tail',
    logo: '/assets/hackathon/long-tail/logo.svg',
    isLocalLogo: true,
  },
];
