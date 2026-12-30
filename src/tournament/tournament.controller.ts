import { Body, Get, Param, ParseIntPipe, Put, Post, Controller, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { SuperAdminGuard } from '../auth/super-admin.guard.js';
import { TournamentService } from './tournament.service.js';

@Controller('tournament')
export class TournamentController {
  constructor(private readonly service: TournamentService) {}

  @Get()
  getPublicData() { return this.service.publicData(); }

  @Get('admin-data')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  getAdminData() { return this.service.adminData(); }

  @Post('fixtures')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  createFixture(@Body() body: { homeTeamId: number; awayTeamId: number; round?: number; fixtureDate?: string | null }) { return this.service.createFixture(body); }

  @Post('fixtures/generate')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  generateFixtures() { return this.service.generateFixtures(); }

  @Put('teams/:id')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  updateTeam(@Param('id', ParseIntPipe) id: number, @Body() body: { teamName?: string; logoPath?: string; roster?: string[] }) {
    return this.service.updateTeam(id, body);
  }

  @Post('fixtures/:id/start')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  startMatch(@Param('id', ParseIntPipe) id: number) {
    return this.service.startMatch(id);
  }

  @Post('fixtures/:id/squad')
  @UseGuards(JwtAuthGuard)
  submitSquad(@Param('id', ParseIntPipe) id: number, @Body() body: { teamId: number; players: { player: string; category: string; deadline: string }[] }) {
    return this.service.submitSquad(id, body);
  }

  @Put('fixtures/:id/schedule')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  updateSchedule(@Param('id', ParseIntPipe) id: number, @Body() body: { fixtureDate?: string | null }) {
    return this.service.updateSchedule(id, body);
  }

  @Put('fixtures/:id/matchmaking')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  saveMatchmaking(@Param('id', ParseIntPipe) id: number, @Body() body: { games: any[] }) {
    return this.service.saveMatchmaking(id, body);
  }

  @Post('fixtures/:id/kickoff')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  kickoff(@Param('id', ParseIntPipe) id: number) {
    return this.service.kickoff(id);
  }

  @Put('fixtures/:id')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  updateFixture(@Param('id', ParseIntPipe) id: number, @Body() body: { games: any[]; manOfTheMatch?: string | null; fixtureDate?: string | null }) {
    return this.service.updateFixture(id, body);
  }

  @Post('final')
  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  createFinal(@Body() body: { homeTeamId: number; awayTeamId: number }) {
    return this.service.addFinal(Number(body.homeTeamId), Number(body.awayTeamId));
  }
}
