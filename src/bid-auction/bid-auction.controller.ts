import { Body, Controller, Get, Patch, Post, Put, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { SuperAdminGuard } from '../auth/super-admin.guard.js';
import { BidAuctionService } from './bid-auction.service.js';

@Controller('bid-auction')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class BidAuctionController {
  constructor(private readonly service: BidAuctionService) {}

  @Get('admin')
  getAdminState() {
    return this.service.getAdminState();
  }

  @Put('teams/:teamId')
  renameTeam(@Param('teamId') teamId: string, @Body() body: { teamName: string }) {
    return this.service.renameTeam(Number(teamId), body.teamName);
  }

  @Put('pool')
  savePool(@Body() body: { bigTimePlayerIds: string[]; epicPlayerIds: string[]; showTimePlayerIds: string[]; captains: { playerId: string; teamId: number }[] }) {
    return this.service.savePool(body.bigTimePlayerIds || [], body.epicPlayerIds || [], body.showTimePlayerIds || [], body.captains || []);
  }

  @Post('pick-random')
  pickRandom(@Body() body: { category?: 'BIG_TIME' | 'EPIC' | 'SHOW_TIME' }) {
    return this.service.pickRandom(body?.category);
  }

  @Post('start')
  startAuction() {
    return this.service.startAuction();
  }

  @Post('bid')
  placeBid(@Body() body: { teamId: number; increment: number }) {
    return this.service.placeBid(Number(body.teamId), Number(body.increment));
  }

  @Post('sold')
  sellToTeam(@Body() body: { teamId: number }) {
    return this.service.sellToTeam(Number(body.teamId));
  }

  @Post('unsold')
  markUnsold() {
    return this.service.markUnsold();
  }

  @Post('undo-sale')
  undoLastSale() {
    return this.service.undoLastSale();
  }

  @Post('end')
  endAuction() {
    return this.service.endAuction();
  }
}
