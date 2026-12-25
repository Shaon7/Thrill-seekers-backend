import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { TournamentTeam } from './tournament-team.entity.js';
import { TournamentFixture } from './tournament-fixture.entity.js';
import { TournamentController } from './tournament.controller.js';
import { TournamentService } from './tournament.service.js';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([TournamentTeam, TournamentFixture])],
  controllers: [TournamentController],
  providers: [TournamentService],
})
export class TournamentModule {}
