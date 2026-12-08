// What the "code from your app" field accepts while the user types: digits,
// plus the space some apps show in the middle ("123 456"). Letters are
// dropped, so the manual setup key shown just above cannot be typed into the
// field by mistake. The server still checks for exactly six digits.
export function sanitizeTotpEntry(input: string): string {
  return input.replace(/[^\d ]/g, '');
}
