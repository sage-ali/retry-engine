import { MigrationInterface, QueryRunner } from "typeorm";

export class InitEntities1780247899897 implements MigrationInterface {
    name = 'InitEntities1780247899897'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "attempts" ("id" SERIAL NOT NULL, "requestId" uuid NOT NULL, "attemptNumber" integer NOT NULL, "madeAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "statusCode" integer, "responseBody" text, "error" text, "waitedMs" integer NOT NULL, CONSTRAINT "PK_295ca261e361fd2fd217754dcac" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "requests" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "url" text NOT NULL, "method" text NOT NULL, "body" text, "status" text NOT NULL DEFAULT 'pending', "maxRetries" integer NOT NULL DEFAULT '5', "backoffMs" integer NOT NULL DEFAULT '1000', "attemptCount" integer NOT NULL DEFAULT '0', "nextRetryAt" TIMESTAMP WITH TIME ZONE NOT NULL, "lastError" text, "result" jsonb, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_0428f484e96f9e6a55955f29b5f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "attempts" ADD CONSTRAINT "FK_ba73269a0a3c1fb462235ac2e98" FOREIGN KEY ("requestId") REFERENCES "requests"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "attempts" DROP CONSTRAINT "FK_ba73269a0a3c1fb462235ac2e98"`);
        await queryRunner.query(`DROP TABLE "requests"`);
        await queryRunner.query(`DROP TABLE "attempts"`);
    }

}
