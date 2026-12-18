-- CreateTable
CREATE TABLE "SavedSignature" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSignature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSignatureSession" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSignatureSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedSignature_email_idx" ON "SavedSignature"("email");

-- CreateIndex
CREATE INDEX "SavedSignatureSession_email_idx" ON "SavedSignatureSession"("email");
