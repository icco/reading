// No imports: the operator commands load this file too.

export const NAME_RULE =
  "Names are 2 to 30 letters, digits, hyphens or underscores."

// Plain ASCII keeps lookalike names to a minimum, and every character allowed
// is safe in an address.
export function isValidName(name: string): boolean {
  return /^[A-Za-z0-9_-]{2,30}$/.test(name)
}
