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

  async savePots(pots: Record<string, string[]>) {
    return this.dataSource.transaction(async (manager) => {
      const state = await this.state(manager);
      if (state.isFinalized) throw new ConflictException('The tournament draw is finalized.');
      const existing = await manager.getRepository(TournamentDrawEntry).find();
      if (existing.some((entry) => entry.drawOrder !== null)) {
        throw new ConflictException('Undo all draw selections before changing pots.');
      }
      const allIds = [1, 2, 3, 4].flatMap((pot) => pots[String(pot)] || []);
      if ([1, 2, 3, 4].some((pot) => (pots[String(pot)] || []).length !== 7) ||
          allIds.length !== 28 || new Set(allIds).size !== 28) {
        throw new BadRequestException('Each of the four pots must contain exactly seven unique players.');
      }
      const foundPlayers = await manager.getRepository(Player).find({
        select: { playerId: true },
        where: allIds.map((playerId) => ({ playerId })),
      });
      if (foundPlayers.length !== 28) throw new BadRequestException('One or more selected players do not exist.');
      const repository = manager.getRepository(TournamentDrawEntry);
      await repository.clear();
      await repository.save([1, 2, 3, 4].flatMap((pot) =>
        (pots[String(pot)] || []).map((playerId) => repository.create({ playerId, pot, groupName: null, drawOrder: null })),
      ));
      return { success: true, message: 'Four pots saved.' };
    });
  }

  async drawNext() {
    return this.dataSource.transaction(async (manager) => {
      const state = await this.state(manager);
      if (state.isFinalized) throw new ConflictException('The tournament draw is finalized.');
      const repository = manager.getRepository(TournamentDrawEntry);
      const entries = await repository.find({ order: { drawOrder: 'ASC' } });
      if (entries.length !== 28) throw new BadRequestException('Assign all 28 players to four pots before drawing.');
      const nextPot = [1, 2, 3, 4].find((pot) => entries.filter((e) => e.pot === pot && e.groupName).length < 7);
      if (!nextPot) throw new ConflictException('All players have been drawn.');
      if (entries.some((e) => e.pot < nextPot && !e.groupName)) {
        throw new ConflictException('Complete the previous pot before drawing the next pot.');
      }
      const availablePlayers = entries.filter((e) => e.pot === nextPot && !e.groupName);
      const availableGroups = GROUPS.filter((group) => !entries.some((e) => e.pot === nextPot && e.groupName === group));
      const player = availablePlayers[Math.floor(Math.random() * availablePlayers.length)];
      const groupName = availableGroups[Math.floor(Math.random() * availableGroups.length)];
      player.groupName = groupName;
      player.drawOrder = Math.max(0, ...entries.map((e) => e.drawOrder || 0)) + 1;
      await repository.save(player);
      return { success: true, selection: player, history: [...entries.filter((e) => e.drawOrder !== null), player] };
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