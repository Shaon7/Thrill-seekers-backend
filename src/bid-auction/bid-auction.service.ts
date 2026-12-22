import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Player } from '../player/player.entity.js';
import { BidAuctionTeam } from './bid-auction-team.entity.js';
import { BidAuctionPlayer } from './bid-auction-player.entity.js';
import { BidAuctionState } from './bid-auction-state.entity.js';
import { BidAuctionBid } from './bid-auction-bid.entity.js';

const BASE_PRICE = 100;
const TEAM_BUDGET = 5000;
const SQUAD_SIZE = 7;

@Injectable()
export class BidAuctionService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Player) private readonly players: Repository<Player>,
    @InjectRepository(BidAuctionTeam) private readonly teams: Repository<BidAuctionTeam>,
    @InjectRepository(BidAuctionPlayer) private readonly pool: Repository<BidAuctionPlayer>,
    @InjectRepository(BidAuctionState) private readonly states: Repository<BidAuctionState>,
    @InjectRepository(BidAuctionBid) private readonly bids: Repository<BidAuctionBid>,
  ) {}

  private async ensureSetup(manager = this.dataSource.manager) {
    const teamRepo = manager.getRepository(BidAuctionTeam);
    const defaults = ['Team A', 'Team B', 'Team C', 'Team D'];
    const currentTeams = await teamRepo.find({ order: { id: 'ASC' } });
    for (let i = currentTeams.length; i < 4; i++) {
      await teamRepo.save(teamRepo.create({ teamName: defaults[i], budget: TEAM_BUDGET, squadLimit: SQUAD_SIZE }));
    }
    let state = await manager.getRepository(BidAuctionState).findOne({ where: { id: 1 } });
    if (!state) state = await manager.getRepository(BidAuctionState).save({
      id: 1, auctionStarted: false, auctionEnded: false, currentPlayerId: null, currentBid: BASE_PRICE, leadingTeamId: null,
    });
    return state;
  }

  async getAdminState() {
    const state = await this.ensureSetup();
    const [teams, pool, bids] = await Promise.all([
      this.teams.find({ order: { id: 'ASC' } }),
      this.pool.find({ order: { id: 'ASC' } }),
      this.bids.find({ order: { id: 'DESC', createdAt: 'DESC' }, take: 30 }),
    ]);
    const ids = [...new Set(pool.map(x => x.playerId))];
    const players = ids.length ? await this.players.find({ where: ids.map(playerId => ({ playerId })), select: { playerId: true, name: true } }) : [];
    const names = new Map(players.map(p => [p.playerId, p.name]));
    const teamById = new Map(teams.map(t => [t.id, t]));
    return {
      settings: { basePrice: BASE_PRICE, budget: TEAM_BUDGET, squadSize: SQUAD_SIZE, bidIncrements: [50, 100] },
      state,
      teams: teams.map(team => ({
        ...team,
        remainingBudget: team.budget - pool.filter(p => p.teamId === team.id && p.status === 'SOLD').reduce((sum, p) => sum + (p.purchasePrice || 0), 0),
        signedPlayers: pool.filter(p => p.teamId === team.id && p.status === 'SOLD').map(p => ({ ...p, name: names.get(p.playerId) || p.playerId })),
      })),
      pool: pool.map(p => ({ ...p, name: names.get(p.playerId) || p.playerId })),
      currentPlayer: state.currentPlayerId ? { playerId: state.currentPlayerId, name: names.get(state.currentPlayerId) || state.currentPlayerId } : null,
      bids: bids.map(b => ({ ...b, playerName: names.get(b.playerId) || b.playerId, teamName: teamById.get(b.teamId)?.teamName || 'Unknown team' })),
    };
  }

  async renameTeam(teamId: number, teamName: string) {
    const name = String(teamName || '').trim();
    if (!name || name.length > 80) throw new BadRequestException('Team name must be 1–80 characters.');
    const team = await this.teams.findOne({ where: { id: teamId } });
    if (!team) throw new NotFoundException('Team not found.');
    team.teamName = name;
    await this.teams.save(team);
    return { success: true, team };
  }

  async savePool(playerIds: string[]) {
    if (!Array.isArray(playerIds) || new Set(playerIds).size !== playerIds.length || playerIds.some(id => !id || typeof id !== 'string')) {
      throw new BadRequestException('Provide a unique list of player IDs.');
    }
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager);
      if (state.auctionStarted) throw new ConflictException('The auction player list is locked after the auction begins.');
      const repo = manager.getRepository(BidAuctionPlayer);
      const existing = await repo.find();
      const soldIds = new Set(existing.filter(p => p.status === 'SOLD').map(p => p.playerId));
      if (playerIds.some(id => soldIds.has(id))) throw new BadRequestException('A sold player cannot be removed or re-added.');
      const found = playerIds.length ? await manager.getRepository(Player).find({ select: { playerId: true }, where: playerIds.map(playerId => ({ playerId })) }) : [];
      if (found.length !== playerIds.length) throw new BadRequestException('One or more player IDs do not exist in the player directory.');
      const removeIds = existing.filter(p => !soldIds.has(p.playerId) && !playerIds.includes(p.playerId)).map(p => p.id);
      if (removeIds.length) await repo.delete(removeIds);
      const present = new Set(existing.map(p => p.playerId));
      const additions = playerIds.filter(id => !present.has(id));
      if (additions.length) await repo.save(additions.map(playerId => repo.create({ playerId, status: 'AVAILABLE', purchasePrice: null, teamId: null, auctionOrder: null })));
      return { success: true, message: 'Auction player pool saved.', total: playerIds.length };
    });
  }

  async pickRandom() {
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager);
      if (state.auctionEnded) throw new ConflictException('The auction has ended.');
      if (state.currentPlayerId) throw new ConflictException('Finish the current player auction first.');
      const repo = manager.getRepository(BidAuctionPlayer);
      const available = await repo.find({ where: [{ status: 'AVAILABLE' }, { status: 'UNSOLD' }] });
      if (!available.length) throw new NotFoundException('No available or unsold players remain in the auction pool.');
      const picked = available[Math.floor(Math.random() * available.length)];
      picked.status = 'SELECTED';
      await repo.save(picked);
      state.currentPlayerId = picked.playerId;
      state.currentBid = BASE_PRICE;
      state.leadingTeamId = null;
      state.updatedAt = new Date();
      await manager.getRepository(BidAuctionState).save(state);
      return { success: true, player: picked, message: 'Random player selected. Start the auction when ready.' };
    });
  }

  async startAuction() {
    const state = await this.ensureSetup();
    if (state.auctionEnded) throw new ConflictException('The auction has ended.');
    if (!state.currentPlayerId) throw new BadRequestException('Pick a random player first.');
    const player = await this.pool.findOne({ where: { playerId: state.currentPlayerId } });
    if (!player || player.status !== 'SELECTED') throw new ConflictException('Selected player is not ready to auction.');
    player.status = 'LIVE';
    await this.pool.save(player);
    state.auctionStarted = true;
    state.updatedAt = new Date();
    await this.states.save(state);
    return { success: true, message: 'Auction started for the selected player.' };
  }

  async placeBid(teamId: number, increment: number) {
    if (![50, 100].includes(increment)) throw new BadRequestException('Bid increase must be ৳50 or ৳100.');
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager);
      if (!state.currentPlayerId) throw new BadRequestException('There is no current player.');
      const poolRepo = manager.getRepository(BidAuctionPlayer);
      const player = await poolRepo.findOne({ where: { playerId: state.currentPlayerId } });
      if (!player || player.status !== 'LIVE') throw new ConflictException('Start the player auction before bidding.');
      const teamRepo = manager.getRepository(BidAuctionTeam);
      const team = await teamRepo.findOne({ where: { id: teamId } });
      if (!team) throw new NotFoundException('Team not found.');
      const signed = await poolRepo.find({ where: { teamId, status: 'SOLD' } });
      if (signed.length >= team.squadLimit) throw new BadRequestException(team.teamName + ' has already filled its squad.');
      const spent = signed.reduce((sum, p) => sum + (p.purchasePrice || 0), 0);
      const nextBid = state.currentBid + increment;
      const reserve = (team.squadLimit - signed.length - 1) * BASE_PRICE;
      if (nextBid > team.budget - spent - reserve) throw new BadRequestException(team.teamName + ' must reserve ৳' + reserve + ' for remaining squad slots.');
      state.currentBid = nextBid;
      state.leadingTeamId = teamId;
      state.updatedAt = new Date();
      await manager.getRepository(BidAuctionState).save(state);
      await manager.getRepository(BidAuctionBid).save({ playerId: player.playerId, teamId, amount: nextBid });
      return { success: true, currentBid: nextBid, leadingTeamId: teamId, message: 'Bid increased to ৳' + nextBid + '.' };
    });
  }

  async sellToTeam(teamId: number) {
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager);
      if (!state.currentPlayerId) throw new BadRequestException('There is no current player to sell.');
      const poolRepo = manager.getRepository(BidAuctionPlayer);
      const player = await poolRepo.findOne({ where: { playerId: state.currentPlayerId } });
      if (!player || player.status !== 'LIVE') throw new ConflictException('Start the auction before selling this player.');
      const team = await manager.getRepository(BidAuctionTeam).findOne({ where: { id: teamId } });
      if (!team) throw new NotFoundException('Select a valid winning team.');
      const signed = await poolRepo.find({ where: { teamId, status: 'SOLD' } });
      const spent = signed.reduce((sum, p) => sum + (p.purchasePrice || 0), 0);
      if (signed.length >= team.squadLimit) throw new BadRequestException(team.teamName + ' has no empty squad slots.');
      const reserve = (team.squadLimit - signed.length - 1) * BASE_PRICE;
      if (state.currentBid > team.budget - spent - reserve) throw new BadRequestException(team.teamName + ' cannot afford this player and still complete its squad.');
      player.status = 'SOLD';
      player.teamId = teamId;
      player.purchasePrice = state.currentBid;
      player.auctionOrder = (await poolRepo.count({ where: { status: 'SOLD' } })) + 1;
      await poolRepo.save(player);
      state.currentPlayerId = null;
      state.currentBid = BASE_PRICE;
      state.leadingTeamId = null;
      state.updatedAt = new Date();
      await manager.getRepository(BidAuctionState).save(state);
      return { success: true, message: player.playerId + ' sold to ' + team.teamName + ' for ৳' + player.purchasePrice + '.', sale: player };
    });
  }

  async markUnsold() {
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager);
      if (!state.currentPlayerId) throw new BadRequestException('There is no current player.');
      const repo = manager.getRepository(BidAuctionPlayer);
      const player = await repo.findOne({ where: { playerId: state.currentPlayerId } });
      if (!player || !['SELECTED', 'LIVE'].includes(player.status)) throw new ConflictException('Current player cannot be marked unsold.');
      player.status = 'UNSOLD';
      await repo.save(player);
      state.currentPlayerId = null;
      state.currentBid = BASE_PRICE;
      state.leadingTeamId = null;
      state.updatedAt = new Date();
      await manager.getRepository(BidAuctionState).save(state);
      return { success: true, message: player.playerId + ' marked UNSOLD and may be randomly selected again.' };
    });
  }

  async undoLastSale() {
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager);
      if (state.auctionEnded) throw new ConflictException('Undo is unavailable after ending the auction.');
      const repo = manager.getRepository(BidAuctionPlayer);
      const last = await repo.findOne({ where: { status: 'SOLD' }, order: { auctionOrder: 'DESC' } });
      if (!last) throw new NotFoundException('There is no sale to undo.');
      last.status = 'AVAILABLE';
      last.teamId = null;
      last.purchasePrice = null;
      last.auctionOrder = null;
      await repo.save(last);
      state.currentPlayerId = null;
      state.currentBid = BASE_PRICE;
      state.leadingTeamId = null;
      state.updatedAt = new Date();
      await manager.getRepository(BidAuctionState).save(state);
      return { success: true, message: 'Last sale of ' + last.playerId + ' was undone.' };
    });
  }

  async endAuction() {
    const state = await this.ensureSetup();
    const teams = await this.teams.find();
    const sold = await this.pool.find({ where: { status: 'SOLD' } });
    const counts = teams.map(team => sold.filter(player => player.teamId === team.id).length);
    if (counts.length !== 4 || counts.some(count => count !== SQUAD_SIZE)) {
      throw new BadRequestException('End auction only when all four teams have signed exactly seven players.');
    }
    if (state.currentPlayerId) throw new ConflictException('Finish or mark the current player unsold first.');
    state.auctionEnded = true;
    state.updatedAt = new Date();
    await this.states.save(state);
    return { success: true, message: 'Auction completed. All four squads are full.' };
  }
}
