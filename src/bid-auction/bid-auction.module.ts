import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { Player } from '../player/player.entity.js';
import { BidAuctionTeam } from './bid-auction-team.entity.js';
import { BidAuctionPlayer } from './bid-auction-player.entity.js';
import { BidAuctionState } from './bid-auction-state.entity.js';
import { BidAuctionBid } from './bid-auction-bid.entity.js';
import { BidAuctionController } from './bid-auction.controller.js';
import { BidAuctionService } from './bid-auction.service.js';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([Player, BidAuctionTeam, BidAuctionPlayer, BidAuctionState, BidAuctionBid]),
  ],
  controllers: [BidAuctionController],
  providers: [BidAuctionService],
})
export class BidAuctionModule {}
