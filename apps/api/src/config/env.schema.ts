import { z } from 'zod';

const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\/.+/, '必须是 postgresql:// 开头的连接地址');

/** 浏览器 Origin 格式：协议 + 主机 + 可选端口，不带路径和结尾斜杠。 */
const origin = z
  .string()
  .regex(/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i, '必须是 https://域名 形式，不带路径和结尾斜杠');

export const ARGON2_DEFAULTS = { memoryKib: 65536, timeCost: 3 } as const;

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: postgresUrl,
    CUSTOMER_ORIGIN: origin,
    ADMIN_ORIGIN: origin,
    /** Express trust proxy 设置：反向代理所在的地址或网段，用于取得客户端真实 IP。 */
    TRUST_PROXY: z.string().min(1).default('loopback'),
    /** 32 字节密钥的 Base64，用于加密数据库中的 TOTP 密钥。 */
    TOTP_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, '必须是 32 字节密钥的 Base64 编码'),
    ARGON2_MEMORY_KIB: z.coerce.number().int().min(1024).default(ARGON2_DEFAULTS.memoryKib),
    ARGON2_TIME_COST: z.coerce.number().int().min(1).default(ARGON2_DEFAULTS.timeCost),
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_ROOT: z.string().min(1).optional(),
    STORAGE_S3_ENDPOINT: z
      .string()
      .regex(/^https?:\/\/.+/, '必须是 http(s):// 地址')
      .optional(),
    STORAGE_S3_REGION: z.string().min(1).default('us-east-1'),
    STORAGE_S3_BUCKET: z.string().min(1).optional(),
    STORAGE_S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    STORAGE_S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    STORAGE_S3_FORCE_PATH_STYLE: z
      .union([z.literal('true'), z.literal('false'), z.boolean()])
      .optional()
      .transform((v) => v === true || v === 'true'),
    IMAGE_PROCESSING_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(4),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.ARGON2_MEMORY_KIB < ARGON2_DEFAULTS.memoryKib) {
      ctx.addIssue({
        code: 'custom',
        path: ['ARGON2_MEMORY_KIB'],
        message: '生产环境不得低于默认值',
      });
    }
    if (env.ARGON2_TIME_COST < ARGON2_DEFAULTS.timeCost) {
      ctx.addIssue({
        code: 'custom',
        path: ['ARGON2_TIME_COST'],
        message: '生产环境不得低于默认值',
      });
    }
    for (const key of ['CUSTOMER_ORIGIN', 'ADMIN_ORIGIN'] as const) {
      if (!env[key].startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: [key], message: '生产环境必须使用 https' });
      }
    }
    if (env.NODE_ENV === 'production' && env.STORAGE_DRIVER !== 's3') {
      ctx.addIssue({
        code: 'custom',
        path: ['STORAGE_DRIVER'],
        message: '生产环境必须使用 s3 存储',
      });
    }
    if (env.STORAGE_DRIVER === 's3') {
      for (const key of [
        'STORAGE_S3_ENDPOINT',
        'STORAGE_S3_BUCKET',
        'STORAGE_S3_ACCESS_KEY_ID',
        'STORAGE_S3_SECRET_ACCESS_KEY',
      ] as const) {
        if (!env[key]) {
          ctx.addIssue({ code: 'custom', path: [key], message: 'S3 模式下必须设置' });
        }
      }
    }
  });

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  logLevel: z.infer<typeof envSchema>['LOG_LEVEL'];
  databaseUrl: string;
  customerOrigin: string;
  adminOrigin: string;
  trustProxy: string;
  totpEncryptionKey: Buffer;
  argon2: { memoryKib: number; timeCost: number };
  storage: {
    driver: 'local' | 's3';
    localRoot: string;
    s3: {
      endpoint: string;
      region: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      forcePathStyle: boolean;
    } | null;
  };
  imageProcessingConcurrency: number;
}

/**
 * 校验环境变量并转换为应用配置。缺少或格式错误时抛出异常，阻止服务以错误配置启动。
 * 错误信息只列出变量名和原因，不包含变量的值，避免把密码写进日志。
 */
export function loadConfig(raw: Record<string, string | undefined>): AppConfig {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`环境变量配置无效：${details}`);
  }
  const env = result.data;
  const localRoot = env.STORAGE_LOCAL_ROOT ?? 'data/object-storage';
  const forcePathStyle = env.STORAGE_S3_FORCE_PATH_STYLE ?? true;
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    databaseUrl: env.DATABASE_URL,
    customerOrigin: env.CUSTOMER_ORIGIN,
    adminOrigin: env.ADMIN_ORIGIN,
    trustProxy: env.TRUST_PROXY,
    totpEncryptionKey: Buffer.from(env.TOTP_ENCRYPTION_KEY, 'base64'),
    argon2: { memoryKib: env.ARGON2_MEMORY_KIB, timeCost: env.ARGON2_TIME_COST },
    storage: {
      driver: env.STORAGE_DRIVER,
      localRoot,
      s3:
        env.STORAGE_DRIVER === 's3'
          ? {
              endpoint: env.STORAGE_S3_ENDPOINT!,
              region: env.STORAGE_S3_REGION,
              bucket: env.STORAGE_S3_BUCKET!,
              accessKeyId: env.STORAGE_S3_ACCESS_KEY_ID!,
              secretAccessKey: env.STORAGE_S3_SECRET_ACCESS_KEY!,
              forcePathStyle,
            }
          : null,
    },
    imageProcessingConcurrency: env.IMAGE_PROCESSING_CONCURRENCY,
  };
}
