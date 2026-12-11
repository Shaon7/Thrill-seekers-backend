import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { Player } from '../player/player.entity.js';
import { TournamentDrawController } from './tournament-draw.controller.js';
import { TournamentDrawEntry } from './tournament-draw-entry.entity.js';
import { TournamentDrawState } from './tournament-draw-state.entity.js';
import { TournamentDrawService } from './tournament-draw.service.js';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([Player, TournamentDrawEntry, TournamentDrawState]),
  ],
  controllers: [TournamentDrawController],
  providers: [TournamentDrawService],
})
export class TournamentDrawModule {}