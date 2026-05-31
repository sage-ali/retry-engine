import { MigrationInterface, QueryRunner } from "typeorm";

export class AddWorkerIndexes1780261943455 implements MigrationInterface {
    name = 'AddWorkerIndexes1780261943455'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE INDEX "idx_requests_worker_query" ON "requests" ("status", "nextRetryAt") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."idx_requests_worker_query"`);
    }

}
