import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { JobHandlersService } from './job-handlers.service';
import { JobLogEntity } from './job-log.entity';
import { JobSchedulerService } from './job-scheduler.service';
import { JobController } from './job.controller';
import { JobEntity } from './job.entity';
import { JobService } from './job.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([JobEntity, JobLogEntity]),
    AuthModule,
    DataScopeModule,
  ],
  controllers: [JobController],
  exports: [JobService],
  providers: [JobService, JobHandlersService, JobSchedulerService],
})
/** 定时任务模块：配置、启停、立即执行、执行记录与单机调度。 */
export class JobModule {}
