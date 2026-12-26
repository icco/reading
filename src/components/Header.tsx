import Logo from "@icco/react-common/Logo"
import { type NavLink, SiteHeader } from "@icco/react-common/SiteHeader"
import Link from "next/link"

import { currentReader } from "@/lib/auth"
import { readerPath } from "@/lib/readers"
import { site } from "@/lib/site"

const signedOut: NavLink[] = [
  { name: "Sign in", href: "/login" },
  { name: "Sign up", href: "/signup" },
]

export async function Header() {
  const reader = await currentReader()
  const links: NavLink[] = reader
    ? [
        { name: "My log", href: readerPath(reader.name) },
        { name: "Add", href: "/add" },
        { name: "Account", href: "/account" },
      ]
    : signedOut
  return (
    <SiteHeader
      links={[...site.navigation, ...links]}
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
