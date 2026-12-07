import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AdminOrSuperAdminGuard } from '../auth/admin-or-super-admin.guard.js';
import { LeagueRegistrationService } from './league-registration.service.js';

@Controller('league-registrations')
export class LeagueRegistrationController {
  constructor(
    private readonly registrationService: LeagueRegistrationService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Post()
  register(@Req() req: any) {
    return this.registrationService.register(req.user?.playerId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  findMine(@Req() req: any) {
    return this.registrationService.findMine(req.user?.playerId);
  }

  @UseGuards(JwtAuthGuard, AdminOrSuperAdminGuard)
  @Get()
  findAll() {
    return this.registrationService.findAll();
  }

  @UseGuards(JwtAuthGuard, AdminOrSuperAdminGuard)
  @Delete(':playerId')
  remove(@Param('playerId') playerId: string) {
    return this.registrationService.remove(playerId);
  }
}
