import { describe, expect, it } from 'vitest';
import { customerRegisterRequestSchema, customerUpdateMeRequestSchema } from './auth.js';
import { normalizePhone } from './profile-fields.js';

const valid = {
  nickname: '小明',
  password: 'river-lamp-42',
  passwordConfirm: 'river-lamp-42',
};

function fieldErrors(input: unknown): Record<string, string> {
  const result = customerRegisterRequestSchema.safeParse(input);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

describe('customerRegisterRequestSchema', () => {
  it('accepts the minimum required fields and fills optional ones with null', () => {
    const parsed = customerRegisterRequestSchema.parse(valid);
    expect(parsed).toMatchObject({ nickname: '小明', realName: null, phone: null });
  });

  it('trims nickname and normalizes an international phone number', () => {
    const parsed = customerRegisterRequestSchema.parse({
      ...valid,
      nickname: '  小明  ',
      realName: '  ',
      phone: '+1 (416) 555-0100',
    });
    expect(parsed.nickname).toBe('小明');
    expect(parsed.realName).toBeNull();
    expect(parsed.phone).toBe('+14165550100');
  });

  it('reports mismatched confirmation on passwordConfirm (AUTH-01)', () => {
    expect(fieldErrors({ ...valid, passwordConfirm: 'river-lamp-43' })).toHaveProperty(
      'passwordConfirm',
    );
  });

  it('reports short and repetitive passwords (AUTH-01)', () => {
    expect(fieldErrors({ ...valid, password: 'short1', passwordConfirm: 'short1' }).password).toBe(
      '密码至少需要 10 位',
    );
    expect(
      fieldErrors({ ...valid, password: 'aaaaaaaaaaaa', passwordConfirm: 'aaaaaaaaaaaa' }),
    ).toHaveProperty('password');
  });

  it('rejects empty nicknames and control characters', () => {
    expect(fieldErrors({ ...valid, nickname: '   ' })).toHaveProperty('nickname');
    expect(fieldErrors({ ...valid, nickname: 'a\u0007b' })).toHaveProperty('nickname');
    expect(fieldErrors({ ...valid, nickname: 'abc\u202Edef' })).toHaveProperty('nickname');
  });

  it('rejects nicknames longer than 32 characters', () => {
    expect(fieldErrors({ ...valid, nickname: '字'.repeat(33) })).toHaveProperty('nickname');
    expect(fieldErrors({ ...valid, nickname: '字'.repeat(32) })).toEqual({});
  });

  it('rejects an invalid phone number', () => {
    expect(fieldErrors({ ...valid, phone: 'abc' })).toHaveProperty('phone');
  });

  it('ignores an invalid timezone instead of failing', () => {
    expect(customerRegisterRequestSchema.parse({ ...valid, timezone: '<script>' }).timezone).toBe(
      undefined,
    );
  });
});

describe('customerUpdateMeRequestSchema (ACC-13)', () => {
  it('rejects attempts to change the login code', () => {
    expect(
      customerUpdateMeRequestSchema.safeParse({ nickname: '新昵称', loginCode: 'PC-22222222' })
        .success,
    ).toBe(false);
  });
});

describe('normalizePhone', () => {
  it.each([
    ['13800138000', '13800138000'],
    ['+86 138-0013-8000', '+8613800138000'],
    ['+81 90.1234.5678', '+819012345678'],
    ['1234', null],
    ['+', null],
    ['12345678901234567890123', null],
    ['138001x8000', null],
  ])('normalizes %j to %j', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });
});
