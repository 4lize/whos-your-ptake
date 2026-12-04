-- CreateEnum
CREATE TYPE "MemberRole" AS ENUM ('SENIOR', 'JUNIOR', 'OBSERVER');

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('ACTIVE', 'LEFT');

-- CreateEnum
CREATE TYPE "RoomType" AS ENUM ('PAIR', 'DIRECT');

-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('TEXT', 'MISSION_CARD');

-- CreateEnum
CREATE TYPE "GrantStatus" AS ENUM ('PENDING', 'ACTIVE', 'DECLINED', 'ENDED');

-- CreateEnum
CREATE TYPE "GrantEndReason" AS ENUM ('REVOKED', 'STOPPED', 'EXPIRED', 'REVEAL', 'PAIR_CHANGED');

-- CreateEnum
CREATE TYPE "PostKind" AS ENUM ('NORMAL', 'MISSION');

-- CreateEnum
CREATE TYPE "MissionTag" AS ENUM ('DELIVERY', 'IMPERSONATE', 'OTHER');

-- CreateEnum
CREATE TYPE "MissionStatus" AS ENUM ('OPEN', 'ACCEPTED', 'SUBMITTED', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "KarmaType" AS ENUM ('MESSAGE', 'POST', 'MISSION_GIVER', 'MISSION_DOER', 'IMPERSONATOR', 'GRANTER');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "realName" TEXT NOT NULL,
    "nickname" TEXT NOT NULL,
    "photoKey" TEXT,
    "contact1" TEXT,
    "contact2" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pool" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "revealedAt" TIMESTAMP(3),
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JoinCode" (
    "id" SERIAL NOT NULL,
    "poolId" INTEGER NOT NULL,
    "role" "MemberRole" NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "JoinCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PoolMember" (
    "id" SERIAL NOT NULL,
    "poolId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "role" "MemberRole" NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "status" "MemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "avatarName" TEXT,
    "avatarKey" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PoolMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pairing" (
    "id" SERIAL NOT NULL,
    "poolId" INTEGER NOT NULL,
    "seniorId" INTEGER NOT NULL,
    "juniorId" INTEGER NOT NULL,
    "activeJuniorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Pairing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatRoom" (
    "id" SERIAL NOT NULL,
    "poolId" INTEGER NOT NULL,
    "type" "RoomType" NOT NULL,
    "pairingId" INTEGER,
    "dmKey" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatRoomMember" (
    "roomId" INTEGER NOT NULL,
    "memberId" INTEGER NOT NULL,
    "lastReadMessageId" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ChatRoomMember_pkey" PRIMARY KEY ("roomId","memberId")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" SERIAL NOT NULL,
    "roomId" INTEGER NOT NULL,
    "senderId" INTEGER NOT NULL,
    "grantId" INTEGER,
    "isWhisper" BOOLEAN NOT NULL DEFAULT false,
    "kind" "MessageKind" NOT NULL DEFAULT 'TEXT',
    "missionId" INTEGER,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImpersonationGrant" (
    "id" SERIAL NOT NULL,
    "poolId" INTEGER NOT NULL,
    "pairingId" INTEGER NOT NULL,
    "impersonatorId" INTEGER NOT NULL,
    "status" "GrantStatus" NOT NULL DEFAULT 'PENDING',
    "endReason" "GrantEndReason",
    "activePairingId" INTEGER,
    "missionId" INTEGER,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "firstUsedAt" TIMESTAMP(3),

    CONSTRAINT "ImpersonationGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Post" (
    "id" SERIAL NOT NULL,
    "poolId" INTEGER NOT NULL,
    "authorId" INTEGER NOT NULL,
    "kind" "PostKind" NOT NULL DEFAULT 'NORMAL',
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostLike" (
    "postId" INTEGER NOT NULL,
    "memberId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostLike_pkey" PRIMARY KEY ("postId","memberId")
);

-- CreateTable
CREATE TABLE "Mission" (
    "id" SERIAL NOT NULL,
    "postId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "tag" "MissionTag" NOT NULL DEFAULT 'OTHER',
    "status" "MissionStatus" NOT NULL DEFAULT 'OPEN',
    "doerId" INTEGER,
    "acceptedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" INTEGER,

    CONSTRAINT "Mission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionInterest" (
    "missionId" INTEGER NOT NULL,
    "memberId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MissionInterest_pkey" PRIMARY KEY ("missionId","memberId")
);

-- CreateTable
CREATE TABLE "KarmaEvent" (
    "id" SERIAL NOT NULL,
    "poolId" INTEGER NOT NULL,
    "memberId" INTEGER NOT NULL,
    "type" "KarmaType" NOT NULL,
    "points" INTEGER NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "dayKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KarmaEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Hint" (
    "id" SERIAL NOT NULL,
    "pairingId" INTEGER NOT NULL,
    "level" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Hint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Guess" (
    "id" SERIAL NOT NULL,
    "juniorId" INTEGER NOT NULL,
    "guessedSeniorId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Guess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "JoinCode_code_key" ON "JoinCode"("code");

-- CreateIndex
CREATE UNIQUE INDEX "JoinCode_poolId_role_key" ON "JoinCode"("poolId", "role");

-- CreateIndex
CREATE INDEX "PoolMember_poolId_role_idx" ON "PoolMember"("poolId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "PoolMember_poolId_userId_key" ON "PoolMember"("poolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "PoolMember_poolId_avatarName_key" ON "PoolMember"("poolId", "avatarName");

-- CreateIndex
CREATE UNIQUE INDEX "Pairing_activeJuniorId_key" ON "Pairing"("activeJuniorId");

-- CreateIndex
CREATE INDEX "Pairing_poolId_idx" ON "Pairing"("poolId");

-- CreateIndex
CREATE INDEX "Pairing_seniorId_idx" ON "Pairing"("seniorId");

-- CreateIndex
CREATE INDEX "Pairing_juniorId_idx" ON "Pairing"("juniorId");

-- CreateIndex
CREATE UNIQUE INDEX "ChatRoom_pairingId_key" ON "ChatRoom"("pairingId");

-- CreateIndex
CREATE UNIQUE INDEX "ChatRoom_dmKey_key" ON "ChatRoom"("dmKey");

-- CreateIndex
CREATE INDEX "ChatRoom_poolId_idx" ON "ChatRoom"("poolId");

-- CreateIndex
CREATE INDEX "ChatRoomMember_memberId_idx" ON "ChatRoomMember"("memberId");

-- CreateIndex
CREATE INDEX "Message_roomId_id_idx" ON "Message"("roomId", "id");

-- CreateIndex
CREATE INDEX "Message_grantId_idx" ON "Message"("grantId");

-- CreateIndex
CREATE UNIQUE INDEX "ImpersonationGrant_activePairingId_key" ON "ImpersonationGrant"("activePairingId");

-- CreateIndex
CREATE INDEX "ImpersonationGrant_pairingId_status_idx" ON "ImpersonationGrant"("pairingId", "status");

-- CreateIndex
CREATE INDEX "ImpersonationGrant_impersonatorId_status_idx" ON "ImpersonationGrant"("impersonatorId", "status");

-- CreateIndex
CREATE INDEX "ImpersonationGrant_poolId_idx" ON "ImpersonationGrant"("poolId");

-- CreateIndex
CREATE INDEX "Post_poolId_kind_createdAt_idx" ON "Post"("poolId", "kind", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Mission_postId_key" ON "Mission"("postId");

-- CreateIndex
CREATE INDEX "Mission_status_idx" ON "Mission"("status");

-- CreateIndex
CREATE INDEX "Mission_doerId_idx" ON "Mission"("doerId");

-- CreateIndex
CREATE INDEX "KarmaEvent_memberId_type_dayKey_idx" ON "KarmaEvent"("memberId", "type", "dayKey");

-- CreateIndex
CREATE INDEX "KarmaEvent_poolId_memberId_idx" ON "KarmaEvent"("poolId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "KarmaEvent_memberId_type_sourceId_key" ON "KarmaEvent"("memberId", "type", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "Hint_pairingId_level_key" ON "Hint"("pairingId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "Guess_juniorId_key" ON "Guess"("juniorId");

-- AddForeignKey
ALTER TABLE "Pool" ADD CONSTRAINT "Pool_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JoinCode" ADD CONSTRAINT "JoinCode_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PoolMember" ADD CONSTRAINT "PoolMember_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PoolMember" ADD CONSTRAINT "PoolMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pairing" ADD CONSTRAINT "Pairing_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pairing" ADD CONSTRAINT "Pairing_seniorId_fkey" FOREIGN KEY ("seniorId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pairing" ADD CONSTRAINT "Pairing_juniorId_fkey" FOREIGN KEY ("juniorId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatRoom" ADD CONSTRAINT "ChatRoom_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatRoom" ADD CONSTRAINT "ChatRoom_pairingId_fkey" FOREIGN KEY ("pairingId") REFERENCES "Pairing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatRoomMember" ADD CONSTRAINT "ChatRoomMember_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "ChatRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatRoomMember" ADD CONSTRAINT "ChatRoomMember_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "ChatRoom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "ImpersonationGrant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImpersonationGrant" ADD CONSTRAINT "ImpersonationGrant_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImpersonationGrant" ADD CONSTRAINT "ImpersonationGrant_pairingId_fkey" FOREIGN KEY ("pairingId") REFERENCES "Pairing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImpersonationGrant" ADD CONSTRAINT "ImpersonationGrant_impersonatorId_fkey" FOREIGN KEY ("impersonatorId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImpersonationGrant" ADD CONSTRAINT "ImpersonationGrant_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostLike" ADD CONSTRAINT "PostLike_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_doerId_fkey" FOREIGN KEY ("doerId") REFERENCES "PoolMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionInterest" ADD CONSTRAINT "MissionInterest_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionInterest" ADD CONSTRAINT "MissionInterest_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KarmaEvent" ADD CONSTRAINT "KarmaEvent_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "Pool"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KarmaEvent" ADD CONSTRAINT "KarmaEvent_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "PoolMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hint" ADD CONSTRAINT "Hint_pairingId_fkey" FOREIGN KEY ("pairingId") REFERENCES "Pairing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guess" ADD CONSTRAINT "Guess_juniorId_fkey" FOREIGN KEY ("juniorId") REFERENCES "PoolMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guess" ADD CONSTRAINT "Guess_guessedSeniorId_fkey" FOREIGN KEY ("guessedSeniorId") REFERENCES "PoolMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
