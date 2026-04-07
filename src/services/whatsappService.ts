/**
 * WhatsApp utility functions for phone formatting and validation.
 * All Z-API calls go through the send-whatsapp Edge Function — secrets never touch the frontend.
 */

/** Remove non-digits, ensure 55 prefix */
export function sanitizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (!digits.startsWith("55")) digits = "55" + digits;
  return digits;
}

/** Valid Brazilian mobile: 55 + 2-digit DDD + 8-or-9 digit number → 12 or 13 digits */
export function validatePhone(phone: string): boolean {
  const clean = phone.replace(/\D/g, "");
  const withPrefix = clean.startsWith("55") ? clean : "55" + clean;
  return /^55\d{10,11}$/.test(withPrefix);
}

/** Format for display: "5511999999999" → "+55 (11) 99999-9999" */
export function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 13) {
    // 55 + 2 DDD + 9 digits
    return `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12) {
    // 55 + 2 DDD + 8 digits
    return `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  return phone; // fallback
}

/** Mask phone for display: "5511999999999" → "+55 (11) 9****-9999" */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length >= 12) {
    const ddd = digits.slice(2, 4);
    const last4 = digits.slice(-4);
    return `+55 (${ddd}) ****-${last4}`;
  }
  return phone;
}
