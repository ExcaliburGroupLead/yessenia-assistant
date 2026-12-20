// Share page paths with Express so deep links work and unknown paths return 404.
// Access control remains on the server and inside the corresponding screens.
export const pages = {
  home: "/",
  login: "/login",
  book: "/book",
  shop: "/shop",
  packages: "/packages",
  services: "/services",
  meet: "/meet",
  about: "/about",
  intake: "/intake/:token",
  review: "/review/:token",
  privacy: "/privacy",
  terms: "/terms",
  contact: "/contact",
  pay: "/pay",
  blog: "/blog",
  education: "/education",
  article: "/blog/:slug",
  account: "/account",
  overview: "/overview",
  insights: "/insights",
  forms: "/forms",
  inbox: "/inbox",
  conversation: "/inbox/:clientId",
  clients: "/clients",
  client: "/clients/:id",
  calendar: "/calendar",
  waitlist: "/waitlist",
  reviews: "/reviews",
  referrals: "/referrals",
  expenses: "/expenses",
  invoices: "/invoices",
  products: "/products",
  marketing: "/marketing",
  blogAdmin: "/blog-admin",
  analytics: "/analytics",
  settings: "/settings",
} as const;

// Route only after the server has resolved access. This never grants a role.
export function signedInHome(role: string) {
  return role === "admin" ? pages.settings : pages.account;
}
