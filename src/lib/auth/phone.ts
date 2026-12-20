/**
 * Chuẩn hoá số di động Việt Nam về dạng quốc tế E.164 mà Supabase yêu cầu (vd. "+84901XXXXXX").
 *
 * Nhận các cách viết thường gặp: "0901 XXX XXX", "0901.XXX.XXX", "84901XXXXXX", "+84 901 XXX XXX".
 * Trả về `null` nếu không phải số di động Việt Nam hợp lệ.
 */
export function normalizeVietnamPhone(input: string): string | null {
  const digits = input.replace(/[\s.\-()]/g, "");

  let national: string;
  if (digits.startsWith("+84")) national = digits.slice(3);
  else if (digits.startsWith("84") && digits.length === 11) national = digits.slice(2);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else return null;

  // Số di động: 9 chữ số, bắt đầu bằng 3, 5, 7, 8 hoặc 9.
  return /^[35789]\d{8}$/.test(national) ? `+84${national}` : null;
}

/** Che bớt số điện thoại khi hiển thị, vd. "+84901XXXXXX" -> "090•••••XX". */
export function maskPhone(e164: string): string {
  const local = e164.replace(/^\+84/, "0");
  return `${local.slice(0, 3)}${"•".repeat(Math.max(local.length - 5, 0))}${local.slice(-2)}`;
}
