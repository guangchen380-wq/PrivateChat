import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 1;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/** AES-256-GCM 加密。输出格式：版本(1) | IV(12) | 认证标签(16) | 密文。 */
export function encryptSecret(key: Buffer, plaintext: Buffer): Buffer {
  if (key.length !== 32) throw new Error('加密密钥必须是 32 字节');
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ciphertext]);
}

/** 解密；密钥错误或数据被篡改时抛出异常。 */
export function decryptSecret(key: Buffer, box: Buffer): Buffer {
  if (box.length < 1 + IV_LENGTH + TAG_LENGTH || box[0] !== VERSION) {
    throw new Error('加密数据格式不正确');
  }
  const iv = box.subarray(1, 1 + IV_LENGTH);
  const tag = box.subarray(1 + IV_LENGTH, 1 + IV_LENGTH + TAG_LENGTH);
  const ciphertext = box.subarray(1 + IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
