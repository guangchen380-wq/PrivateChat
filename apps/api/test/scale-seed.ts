import { LOGIN_CODE_ALPHABET, LOGIN_CODE_PREFIX } from '@privatechat/shared';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import type { PasswordHasher } from '../src/security/password-hasher.service.js';

export interface ScaleSeedOptions {
  customers: number;
  messagesPerCustomer: number;
  passwordHash: string;
  now: Date;
}

function scaleLoginCode(index: number): string {
  let n = index;
  let body = '';
  for (let i = 0; i < 8; i++) {
    body = LOGIN_CODE_ALPHABET[n % LOGIN_CODE_ALPHABET.length]! + body;
    n = Math.floor(n / LOGIN_CODE_ALPHABET.length);
  }
  return LOGIN_CODE_PREFIX + body;
}

/** OPS-01：批量造客户与会话历史（直写库，避免 HTTP 注册）。 */
export async function seedScaleData(
  prisma: PrismaService,
  hasher: PasswordHasher,
  options: Pick<ScaleSeedOptions, 'customers' | 'messagesPerCustomer'> & { now: Date },
): Promise<{ passwordHash: string; customerIds: string[] }> {
  const passwordHash = await hasher.hash('scale-test-password-9');
  const batch = 50;
  const customerIds: string[] = [];

  for (let start = 1; start <= options.customers; start += batch) {
    const end = Math.min(options.customers, start + batch - 1);
    const slice = [];
    for (let i = start; i <= end; i++) {
      slice.push({
        loginCode: scaleLoginCode(i),
        passwordHash,
        nickname: `客户${i}`,
        createdAt: options.now,
        updatedAt: options.now,
        passwordChangedAt: options.now,
      });
    }
    await prisma.customer.createMany({ data: slice });
    const rows = await prisma.customer.findMany({
      where: { loginCode: { in: slice.map((s) => s.loginCode) } },
      select: { id: true },
      orderBy: { loginCode: 'asc' },
    });
    customerIds.push(...rows.map((r) => r.id));
    await prisma.conversation.createMany({
      data: rows.map((r) => ({
        customerId: r.id,
        createdAt: options.now,
        updatedAt: options.now,
      })),
    });
  }

  const msgs = options.messagesPerCustomer;
  if (msgs > 0) {
    await prisma.$executeRawUnsafe(
      `
      WITH conv AS (
        SELECT id AS conversation_id, customer_id
        FROM conversations
        WHERE customer_id = ANY($1::uuid[])
      )
      INSERT INTO messages (
        id, conversation_id, seq, sender_type, client_message_id, kind, text_content, created_at
      )
      SELECT
        gen_random_uuid(),
        c.conversation_id,
        g.seq,
        'customer'::message_sender_type,
        gen_random_uuid(),
        'text'::message_kind,
        'scale',
        $2::timestamptz - (g.seq || ' seconds')::interval
      FROM conv c
      CROSS JOIN LATERAL generate_series(1, $3::int) AS g(seq)
    `,
      customerIds,
      options.now,
      msgs,
    );

    await prisma.$executeRawUnsafe(
      `
      UPDATE conversations c
      SET
        last_seq = $2::bigint,
        last_message_at = $3::timestamptz,
        admin_unread_count = CASE WHEN $2::int % 2 = 0 THEN 0 ELSE 1 END,
        customer_unread_count = 0,
        updated_at = $3::timestamptz
      WHERE customer_id = ANY($1::uuid[])
    `,
      customerIds,
      BigInt(msgs),
      options.now,
    );
  }

  return { passwordHash, customerIds };
}
