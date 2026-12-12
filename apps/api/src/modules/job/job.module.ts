import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { JobLogEntity } from './entities/job-log.entity';
import { JobEntity } from './entities/job.entity';
import { JobHandlersService } from './job-handlers.service';
import { JobLockService } from './job-lock.service';
import { JobSchedulerService } from './job-scheduler.service';
import { JobController } from './job.controller';
import { JobService } from './job.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([JobEntity, JobLogEntity]),
    AuthModule,
    DataScopeModule,
  ],
  controllers: [JobController],
  exports: [JobLockService, JobService],
  providers: [
    JobService,
    JobHandlersService,
    JobLockService,
    JobSchedulerService,
  ],
})
/** 定时任务模块：配置、启停、立即执行、执行记录与分布式调度。 */
export class JobModule {}
