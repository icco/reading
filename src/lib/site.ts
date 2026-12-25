import type { NavLink } from "@icco/react-common/SiteHeader"

export const site = {
  name: "Nat and Mel's Reading Log",
  description: "What Nat and Mel read, by year: books, papers and fanfic.",
  url: "https://reading.natwelch.com",
  repository: "https://github.com/icco/reading",
  navigation: [] satisfies NavLink[],
  analyticsPath: "",
  // Note timestamps are shown in this zone.
  timeZone: "America/New_York",
  footer: {
    showRecurseCenter: true,
    showPrivacyPolicy: true,
    showSocial: false,
    showRecurseRing: false,
    showXXIIVVRing: false,
  },
} as const
