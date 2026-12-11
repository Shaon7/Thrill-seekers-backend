import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { SuperAdminGuard } from '../auth/super-admin.guard.js';
import { TournamentDrawService } from './tournament-draw.service.js';

@Controller('tournament-draw')
export class TournamentDrawController {
  constructor(private readonly service: TournamentDrawService) {}

  @Get('table')
  getPublicTable() {
    return this.service.getPublicTable();
  }

  @Get('players')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  getAllPlayersForDraw() {
    return this.service.getAllPlayersForDraw();
  }

  @Get('admin')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  getAdminState() {
    return this.service.getAdminState();
  }

  @Put('pots')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  savePot(@Body() body: { pot: number; playerIds: string[] }) {
    return this.service.savePot(Number(body.pot), body.playerIds || []);
  }

  @Post('draw')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  drawNext() {
    return this.service.drawNext();
  }

  @Post('undo')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  undoLast() {
    return this.service.undoLast();
  }

  @Post('finalize')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  finalize() {
    return this.service.finalize();
  }
}