import Logo from "@icco/react-common/Logo"
import { type NavLink, SiteHeader } from "@icco/react-common/SiteHeader"
import Link from "next/link"

import { currentReader } from "@/lib/auth"
import { site } from "@/lib/site"

const signedOut: NavLink[] = [{ name: "Sign in", href: "/login" }]
const signedIn: NavLink[] = [
  { name: "Add", href: "/add" },
  { name: "Account", href: "/account" },
]

export async function Header() {
  const reader = await currentReader()
  return (
    <SiteHeader
      links={[...site.navigation, ...(reader ? signedIn : signedOut)]}
      brand={
        <Link
          href="/"
          aria-label={`${site.name} home`}
          className="flex items-center gap-3 font-semibold"
        >
          <span aria-hidden="true">
            <Logo size={40} className="stroke-current" />
          </span>
          <span>{site.name}</span>
        </Link>
      }
    />
  )
}
