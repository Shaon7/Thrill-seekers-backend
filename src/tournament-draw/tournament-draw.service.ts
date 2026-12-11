import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Player } from '../player/player.entity.js';
import { TournamentDrawEntry } from './tournament-draw-entry.entity.js';
import { TournamentDrawState } from './tournament-draw-state.entity.js';

const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

@Injectable()
export class TournamentDrawService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Player) private readonly players: Repository<Player>,
    @InjectRepository(TournamentDrawEntry) private readonly entries: Repository<TournamentDrawEntry>,
    @InjectRepository(TournamentDrawState) private readonly states: Repository<TournamentDrawState>,
  ) {}

  private async state(manager = this.dataSource.manager) {
    let state = await manager.getRepository(TournamentDrawState).findOne({ where: { id: 1 } });
    if (!state) state = await manager.getRepository(TournamentDrawState).save({ id: 1, isFinalized: false });
    return state;
  }

  // Returns every player in the main player table, including manually added players.
  // Keep this endpoint independent from draw tables so the player list can load
  // even before the tournament-draw SQL migration has been applied.
  async getAllPlayersForDraw() {
    return this.players.find({
      select: { playerId: true, name: true },
      order: { id: 'ASC' },
    });
  }

  async getPublicTable() {
    const entries = await this.entries.find({ order: { groupName: 'ASC', pot: 'ASC' } });
    const ids = entries.map((entry) => entry.playerId);
    const players = ids.length ? await this.players.find({ where: ids.map((playerId) => ({ playerId })) }) : [];
    const byId = new Map(players.map((player) => [player.playerId, { playerId: player.playerId, name: player.name }]));
    return {
      groups: GROUPS.map((group) => ({
        group,
        players: entries.filter((entry) => entry.groupName === group)
          .sort((a, b) => a.pot - b.pot)
          .map((entry) => ({ ...byId.get(entry.playerId), pot: entry.pot })),
      })),
      published: (await this.state()).isFinalized,
    };
  }

  async getAdminState() {
    const [entries, state] = await Promise.all([
      this.entries.find({ order: { pot: 'ASC', drawOrder: 'ASC' } }),
      this.state(),
    ]);
    return {
      pots: [1, 2, 3, 4].map((pot) => entries.filter((entry) => entry.pot === pot)),
      groups: GROUPS.map((group) => ({
        group,
        players: entries.filter((entry) => entry.groupName === group).sort((a, b) => a.pot - b.pot),
      })),
      history: entries.filter((entry) => entry.drawOrder !== null).sort((a, b) => a.drawOrder! - b.drawOrder!),
      isFinalized: state.isFinalized,
    };
  }

  async savePot(pot: number, playerIds: string[]) {
    if (![1, 2, 3, 4].includes(pot)) {
      throw new BadRequestException('Pot must be between 1 and 4.');
    }
    if (!Array.isArray(playerIds) || playerIds.length > 7 || new Set(playerIds).size !== playerIds.length) {
      throw new BadRequestException('A pot can contain 0 to 7 unique players.');
    }

    return this.dataSource.transaction(async (manager) => {
      const state = await this.state(manager);
      if (state.isFinalized) throw new ConflictException('The tournament draw is finalized.');
      const repository = manager.getRepository(TournamentDrawEntry);
      const existing = await repository.find();
      if (existing.some((entry) => entry.drawOrder !== null)) {
        throw new ConflictException('Pot assignments are locked after the draw starts.');
      }

      const otherPotIds = new Set(existing.filter((entry) => entry.pot !== pot).map((entry) => entry.playerId));
      if (playerIds.some((playerId) => otherPotIds.has(playerId))) {
        throw new BadRequestException('A player can be assigned to only one pot.');
      }

      if (playerIds.length) {
        const foundPlayers = await manager.getRepository(Player).find({
          select: { playerId: true },
          where: playerIds.map((playerId) => ({ playerId })),
        });
        if (foundPlayers.length !== playerIds.length) {
          throw new BadRequestException('One or more selected players do not exist.');
        }
      }

      await repository.delete({ pot });
      if (playerIds.length) {
        await repository.save(playerIds.map((playerId) => repository.create({
          playerId, pot, groupName: null, drawOrder: null,
        })));
      }
      return { success: true, message: `Pot ${pot} saved with ${playerIds.length} player(s).` };
    });
  }

  async drawNext() {
    return this.dataSource.transaction(async (manager) => {
      const state = await this.state(manager);
      if (state.isFinalized) throw new ConflictException('The tournament draw is finalized.');
      const repository = manager.getRepository(TournamentDrawEntry);
      const entries = await repository.find();
      const counts = [1, 2, 3, 4].map((pot) => entries.filter((entry) => entry.pot === pot).length);
      if (counts.some((count) => count !== 7) || entries.length !== 28 || new Set(entries.map((entry) => entry.playerId)).size !== 28) {
        throw new BadRequestException('Save exactly seven unique players in each of the four pots before drawing.');
      }

      const drawn = entries.filter((entry) => entry.drawOrder !== null);
      const nextOrder = drawn.length + 1;
      if (nextOrder > 28) throw new ConflictException('All players have been drawn.');

      // Fixed sequence: Group A Pots 1–4, then Group B Pots 1–4, through Group G.
      const groupName = GROUPS[Math.floor((nextOrder - 1) / 4)];
      const nextPot = ((nextOrder - 1) % 4) + 1;
      const player = entries
        .filter((entry) => entry.pot === nextPot && entry.drawOrder === null)
        .sort(() => Math.random() - 0.5)[0];

      if (!player) throw new ConflictException(`No available player remains in Pot ${nextPot}.`);
      player.groupName = groupName;
      player.drawOrder = nextOrder;
      await repository.save(player);
      return { success: true, selection: player, history: [...drawn, player].sort((a, b) => a.drawOrder! - b.drawOrder!) };
    });
  }

  async undoLast() {
    return this.dataSource.transaction(async (manager) => {
      const state = await this.state(manager);
      if (state.isFinalized) throw new ConflictException('Undo is unavailable after finalizing the draw.');
      const repository = manager.getRepository(TournamentDrawEntry);
      const last = await repository.findOne({ where: {}, order: { drawOrder: 'DESC' } });
      if (!last || last.drawOrder === null) throw new NotFoundException('There is no draw selection to undo.');
      last.groupName = null;
      last.drawOrder = null;
      await repository.save(last);
      return { success: true, undone: { playerId: last.playerId, pot: last.pot } };
    });
  }

  async finalize() {
    return this.dataSource.transaction(async (manager) => {
      const entries = await manager.getRepository(TournamentDrawEntry).find();
      if (entries.length !== 28 || entries.some((entry) => !entry.groupName)) {
        throw new BadRequestException('Complete all 28 selections before finalizing.');
      }
      const state = await this.state(manager);
      state.isFinalized = true;
      await manager.getRepository(TournamentDrawState).save(state);
      return { success: true, message: 'Tournament groups finalized.' };
    });
  }
}