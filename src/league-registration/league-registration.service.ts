import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';

import { LeagueRegistration } from './league-registration.entity.js';
import { Player } from '../player/player.entity.js';

@Injectable()
export class LeagueRegistrationService {
  constructor(
    @InjectRepository(LeagueRegistration)
    private readonly registrationRepository: Repository<LeagueRegistration>,

    @InjectRepository(Player)
    private readonly playerRepository: Repository<Player>,
  ) {}

  // A registration is a global expression of interest in the upcoming league.
  // It is not associated with any division and never changes a division roster.
  async register(playerId: string) {
    if (!playerId) {
      throw new NotFoundException('Logged-in player information was not found.');
    }

    const player = await this.playerRepository.findOne({
      where: { playerId },
    });

    if (!player) {
      throw new NotFoundException('Player not found.');
    }

    const existing = await this.registrationRepository.findOne({
      where: { playerId },
    });

    if (existing) {
      return {
        success: true,
        alreadyRegistered: true,
        message: 'Your interest in participating is already registered.',
        registration: existing,
      };
    }

    const registration = this.registrationRepository.create({ playerId });
    const saved = await this.registrationRepository.save(registration);

    return {
      success: true,
      alreadyRegistered: false,
      message: 'Your interest in participating has been recorded.',
      registration: saved,
    };
  }

  async findMine(playerId: string) {
    if (!playerId) {
      throw new NotFoundException('Logged-in player information was not found.');
    }

    return this.registrationRepository.findOne({
      where: { playerId },
    });
  }

  async findAll() {
    const registrations = await this.registrationRepository.find({
      order: { registeredAt: 'ASC' },
    });

    const playerIds = [...new Set(registrations.map((item) => item.playerId))];
    const players = playerIds.length
      ? await this.playerRepository.find({
          where: { playerId: In(playerIds) },
        })
      : [];

    const playerMap = new Map(
      players.map((player) => [
        player.playerId,
        {
          playerId: player.playerId,
          name: player.name,
          email: player.email,
          deviceName: player.deviceName,
        },
      ]),
    );

    return registrations.map((registration) => ({
      ...registration,
      player: playerMap.get(registration.playerId) || null,
    }));
  }

  // Admins can remove a processed registration from the current interest list.
  // The player's division membership is not affected.
  async remove(playerId: string) {
    const result = await this.registrationRepository.delete({ playerId });

    if (!result.affected) {
      throw new NotFoundException('Registration not found.');
    }

    return {
      success: true,
      message: 'Registration removed from the interest list.',
      playerId,
    };
  }
}
