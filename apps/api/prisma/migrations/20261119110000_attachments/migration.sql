-- CreateEnum
CREATE TYPE "attachment_status" AS ENUM ('pending', 'attached');

-- CreateEnum
CREATE TYPE "attachment_uploader_type" AS ENUM ('customer', 'admin');

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "uploader_type" "attachment_uploader_type" NOT NULL,
    "uploader_id" UUID NOT NULL,
    "storage_key" VARCHAR(512) NOT NULL,
    "thumb_storage_key" VARCHAR(512) NOT NULL,
    "mime_type" VARCHAR(64) NOT NULL,
    "file_size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "status" "attachment_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "attachments_storage_key_key" ON "attachments"("storage_key");
CREATE UNIQUE INDEX "attachments_thumb_storage_key_key" ON "attachments"("thumb_storage_key");
CREATE INDEX "attachments_status_created_at_idx" ON "attachments"("status", "created_at");

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_positive" CHECK ("file_size" > 0);
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_dimensions_positive" CHECK ("width" > 0 AND "height" > 0);

CREATE UNIQUE INDEX "messages_attachment_id_key" ON "messages"("attachment_id");

ALTER TABLE "messages" ADD CONSTRAINT "messages_attachment_id_fkey" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;