import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Check your email",
  robots: { index: false },
}

// The address is not repeated here: the page looks the same for every sign-up.
export default function SentPage() {
  return (
    <>
      <h1>Check your email</h1>
      <p className="mt-4">
        We sent a link to confirm your address. It works for 24 hours. Once you
        have confirmed, sign in with your name and password.
      </p>
      <p className="mt-4">
        If nothing arrives, <Link href="/login">sign in</Link> with your name
        and password to send it again.
      </p>
    </>
  )
}
