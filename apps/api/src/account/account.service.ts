import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { DELETE_ACCOUNT_MISMATCH, isAccountDeletionConfirmed } from "@margem/shared";
import { PrismaService } from "../prisma/prisma.service";
import { hashEmailForLogs } from "../security/client-fingerprint";
import { withAuditContext } from "../security/request-context";
import { SourceIngestQueue } from "../sources/source-ingest.queue";
import { AccountCleanupQueue } from "./account-cleanup.queue";

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cleanup: AccountCleanupQueue,
    private readonly ingestQueue: SourceIngestQueue,
  ) {}

  async deleteAccount(userId: string, confirmation: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user) {
      throw new NotFoundException("Resource not found");
    }
    if (!isAccountDeletionConfirmed(confirmation, user.email)) {
      throw new BadRequestException({
        code: DELETE_ACCOUNT_MISMATCH,
        message: "Confirmation does not match the account e-mail",
      });
    }

    const owned = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Notebook" WHERE "ownerId" = ${userId} FOR UPDATE`;

      const notebooks = await tx.notebook.findMany({
        where: { ownerId: userId },
        select: { id: true },
      });
      const notebookIds = notebooks.map((notebook) => notebook.id);
      const sources = await tx.source.findMany({
        where: { notebookId: { in: notebookIds } },
        select: { id: true, type: true, storageKey: true },
      });

      await tx.magicLinkToken.deleteMany({ where: { email: user.email } });
      await tx.user.delete({ where: { id: userId } });
      await tx.auditLog.create({
        data: withAuditContext({
          userId: null,
          action: "account.deleted",
          metadata: {
            emailHash: hashEmailForLogs(user.email),
            notebooks: notebookIds.length,
            sources: sources.length,
          },
        }),
      });

      return {
        notebookIds,
        sourceIds: sources.map((source) => source.id),
        storageKeys: sources.flatMap((source) =>
          source.type === "file" && source.storageKey ? [source.storageKey] : [],
        ),
      };
    });

    this.logger.log(
      { notebooks: owned.notebookIds.length, files: owned.storageKeys.length },
      "account.deleted",
    );

    await this.ingestQueue.discardJobs(owned.sourceIds).catch((error: unknown) => {
      this.logger.warn(
        { error: error instanceof Error ? error.message : String(error) },
        "account.discard_jobs_failed",
      );
    });
    await this.cleanup
      .afterDeletion({ storageKeys: owned.storageKeys, notebookIds: owned.notebookIds })
      .catch((error: unknown) => {
        this.logger.error(
          { error: error instanceof Error ? error.message : String(error) },
          "account.cleanup_failed",
        );
      });
  }
}
