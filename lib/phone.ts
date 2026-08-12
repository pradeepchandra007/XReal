// Strips formatting (spaces, dashes, brackets) and any +91 / 91 / leading-0
// prefix so the same number typed different ways validates the same.
export function normalizePhone(input: string): string {
  const digits = (input ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function isValidPhone(input: string): boolean {
  return normalizePhone(input).length === 10;
}

export const PHONE_ERROR = 'Please enter a valid 10-digit mobile number.';
