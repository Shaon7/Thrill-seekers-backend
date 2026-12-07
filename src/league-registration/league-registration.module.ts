import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { Player } from '../player/player.entity.js';
import { LeagueRegistration } from './league-registration.entity.js';
import { LeagueRegistrationController } from './league-registration.controller.js';
import { LeagueRegistrationService } from './league-registration.service.js';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([LeagueRegistration, Player]),
  ],
  controllers: [LeagueRegistrationController],
  providers: [LeagueRegistrationService],
  exports: [LeagueRegistrationService],
})
export class LeagueRegistrationModule {}
