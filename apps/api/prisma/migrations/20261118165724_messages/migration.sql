-- CreateEnum
CREATE TYPE "message_sender_type" AS ENUM ('customer', 'admin');

-- CreateEnum
CREATE TYPE "message_kind" AS ENUM ('text', 'image');

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "sender_type" "message_sender_type" NOT NULL,
    "sender_admin_id" UUID,
    "client_message_id" UUID NOT NULL,
    "kind" "message_kind" NOT NULL,
    "text_content" TEXT,
    "attachment_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "messages_conversation_id_seq_idx" ON "messages"("conversation_id", "seq" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "messages_conversation_id_seq_key" ON "messages"("conversation_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "messages_conversation_id_sender_type_client_message_id_key" ON "messages"("conversation_id", "sender_type", "client_message_id");

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_admin_id_fkey" FOREIGN KEY ("sender_admin_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_admin_consistency" CHECK (
  (sender_type = 'admin' AND sender_admin_id IS NOT NULL)
  OR (sender_type = 'customer' AND sender_admin_id IS NULL)
);

ALTER TABLE "messages" ADD CONSTRAINT "messages_kind_content_consistency" CHECK (
  (
    kind = 'text'
    AND text_content IS NOT NULL
    AND btrim(text_content) <> ''
    AND char_length(text_content) <= 10000
    AND attachment_id IS NULL
  )
  OR (
    kind = 'image'
    AND attachment_id IS NOT NULL
    AND text_content IS NULL
  )
);
