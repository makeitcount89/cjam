export const SITE = {
  name: "Savings Scout",
  tagline: "Find the savings account that pays you the most",
  description:
    "Compare every Australian savings account using the official open banking data banks publish daily. See exactly how much interest you'd earn, conditions included.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
};
