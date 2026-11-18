-- CreateEnum
CREATE TYPE "customer_status" AS ENUM ('active', 'disabled', 'deleted');

-- CreateEnum
CREATE TYPE "session_revoke_reason" AS ENUM ('logout', 'password_changed', 'admin_revoked', 'account_disabled', 'account_deleted', 'password_reset', 'self_revoked');

-- CreateEnum
CREATE TYPE "auth_realm" AS ENUM ('customer', 'admin', 'customer_recovery');

-- CreateEnum
CREATE TYPE "actor_type" AS ENUM ('admin', 'customer', 'system');

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "login_code" VARCHAR(11) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "nickname" VARCHAR(32) NOT NULL,
    "real_name" VARCHAR(50),
    "phone" VARCHAR(32),
    "status" "customer_status" NOT NULL DEFAULT 'active',
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "disabled_at" TIMESTAMPTZ(3),
    "disabled_reason" VARCHAR(200),
    "deleted_at" TIMESTAMPTZ(3),
    "deleted_by_admin_id" UUID,
    "last_timezone" VARCHAR(64),
    "registered_ip" INET,
    "password_changed_at" TIMESTAMPTZ(3) NOT NULL,
    "last_login_at" TIMESTAMPTZ(3),
    "last_active_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" VARCHAR(32) NOT NULL,
    "totp_secret_enc" BYTEA,
    "totp_last_used_step" BIGINT,
    "mfa_enabled_at" TIMESTAMPTZ(3),
    "password_changed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_recovery_codes" (
    "id" UUID NOT NULL,
    "admin_user_id" UUID NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_recovery_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_sessions" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "device_type" VARCHAR(64) NOT NULL,
    "user_agent" VARCHAR(300),
    "created_ip" INET,
    "last_ip" INET,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "last_active_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoke_reason" "session_revoke_reason",

    CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "admin_user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "device_type" VARCHAR(64) NOT NULL,
    "user_agent" VARCHAR(300),
    "created_ip" INET,
    "last_ip" INET,
    "mfa_verified_at" TIMESTAMPTZ(3),
    "reauth_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "last_active_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoke_reason" "session_revoke_reason",

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_recovery_tokens" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_by_admin_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_recovery_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" BIGSERIAL NOT NULL,
    "realm" "auth_realm" NOT NULL,
    "identifier" VARCHAR(64) NOT NULL,
    "ip" INET NOT NULL,
    "success" BOOLEAN NOT NULL,
    "failure_reason" VARCHAR(32),
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "actor_type" "actor_type" NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(64) NOT NULL,
    "target_type" VARCHAR(32),
    "target_id" UUID,
    "ip" INET,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" VARCHAR(64) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_admin_id" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "last_seq" BIGINT NOT NULL DEFAULT 0,
    "last_message_at" TIMESTAMPTZ(3),
    "admin_delivered_seq" BIGINT NOT NULL DEFAULT 0,
    "admin_read_seq" BIGINT NOT NULL DEFAULT 0,
    "customer_delivered_seq" BIGINT NOT NULL DEFAULT 0,
    "customer_read_seq" BIGINT NOT NULL DEFAULT 0,
    "admin_unread_count" INTEGER NOT NULL DEFAULT 0,
    "customer_unread_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customers_login_code_key" ON "customers"("login_code");

-- CreateIndex
CREATE INDEX "customers_phone_idx" ON "customers"("phone");

-- CreateIndex
CREATE INDEX "customers_nickname_idx" ON "customers"("nickname");

-- CreateIndex
CREATE INDEX "customers_real_name_idx" ON "customers"("real_name");

-- CreateIndex
CREATE INDEX "customers_created_at_idx" ON "customers"("created_at");

-- CreateIndex
CREATE INDEX "customers_last_active_at_idx" ON "customers"("last_active_at");

-- CreateIndex
CREATE INDEX "customers_registered_ip_created_at_idx" ON "customers"("registered_ip", "created_at");

-- CreateIndex
CREATE INDEX "customers_deleted_by_admin_id_idx" ON "customers"("deleted_by_admin_id");

-- CreateIndex
CREATE UNIQUE INDEX "admin_users_username_key" ON "admin_users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "admin_recovery_codes_admin_user_id_code_hash_key" ON "admin_recovery_codes"("admin_user_id", "code_hash");

-- CreateIndex
CREATE UNIQUE INDEX "customer_sessions_token_hash_key" ON "customer_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "customer_sessions_customer_id_revoked_at_idx" ON "customer_sessions"("customer_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_token_hash_key" ON "admin_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "admin_sessions_admin_user_id_revoked_at_idx" ON "admin_sessions"("admin_user_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_recovery_tokens_token_hash_key" ON "customer_recovery_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "customer_recovery_tokens_customer_id_idx" ON "customer_recovery_tokens"("customer_id");

-- CreateIndex
CREATE INDEX "customer_recovery_tokens_created_by_admin_id_idx" ON "customer_recovery_tokens"("created_by_admin_id");

-- CreateIndex
CREATE INDEX "login_attempts_realm_identifier_created_at_idx" ON "login_attempts"("realm", "identifier", "created_at");

-- CreateIndex
CREATE INDEX "login_attempts_realm_ip_created_at_idx" ON "login_attempts"("realm", "ip", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "audit_logs_target_type_target_id_idx" ON "audit_logs"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");

-- CreateIndex
CREATE INDEX "system_settings_updated_by_admin_id_idx" ON "system_settings"("updated_by_admin_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_customer_id_key" ON "conversations"("customer_id");

-- CreateIndex
CREATE INDEX "conversations_last_message_at_idx" ON "conversations"("last_message_at" DESC);

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_deleted_by_admin_id_fkey" FOREIGN KEY ("deleted_by_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_recovery_codes" ADD CONSTRAINT "admin_recovery_codes_admin_user_id_fkey" FOREIGN KEY ("admin_user_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_user_id_fkey" FOREIGN KEY ("admin_user_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_recovery_tokens" ADD CONSTRAINT "customer_recovery_tokens_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_recovery_tokens" ADD CONSTRAINT "customer_recovery_tokens_created_by_admin_id_fkey" FOREIGN KEY ("created_by_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_admin_id_fkey" FOREIGN KEY ("updated_by_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 检查约束（Prisma schema 无法表达）
ALTER TABLE "customers"
  ADD CONSTRAINT "customers_login_code_format" CHECK ("login_code" ~ '^PC-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$'),
  ADD CONSTRAINT "customers_nickname_not_blank" CHECK (length(btrim("nickname")) > 0),
  ADD CONSTRAINT "customers_deleted_consistency" CHECK (("status" = 'deleted') = ("deleted_at" IS NOT NULL));

ALTER TABLE "admin_users"
  ADD CONSTRAINT "admin_users_username_lowercase" CHECK ("username" = lower("username"));

ALTER TABLE "conversations"
  ADD CONSTRAINT "conversations_counters_non_negative" CHECK (
    "last_seq" >= 0 AND "admin_delivered_seq" >= 0 AND "admin_read_seq" >= 0
    AND "customer_delivered_seq" >= 0 AND "customer_read_seq" >= 0
    AND "admin_unread_count" >= 0 AND "customer_unread_count" >= 0
  );