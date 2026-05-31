import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import appConfig from './config/app.config';
import databaseConfig from './config/database.config';
import { RequestEntity } from './requests/entities/request.entity';
import { AttemptEntity } from './requests/entities/attempt.entity';
import { RequestsModule } from './requests/requests.module';
import { WorkerModule } from './worker/worker.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, databaseConfig],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('database.host'),
        port: config.get<number>('database.port'),
        username: config.get<string>('database.username'),
        password: config.get<string>('database.password'),
        database: config.get<string>('database.database'),
        entities: [RequestEntity, AttemptEntity],
        migrations: [__dirname + '/database/migrations/*.{ts,js}'],
        synchronize: false,
      }),
    }),
    RequestsModule,
    WorkerModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
