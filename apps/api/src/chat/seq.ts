/** 消息序号在 API 中以十进制字符串传输，避免 JSON 丢失 BigInt 精度。 */
export function seqToString(value: bigint): string {
  return value.toString();
}

export function parseSeq(value: string): bigint {
  return BigInt(value);
}

export function maxSeq(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}
