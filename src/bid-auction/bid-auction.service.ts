import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Player } from '../player/player.entity.js';
import { BidAuctionTeam } from './bid-auction-team.entity.js';
import { BidAuctionPlayer } from './bid-auction-player.entity.js';
import { BidAuctionState } from './bid-auction-state.entity.js';
import { BidAuctionBid } from './bid-auction-bid.entity.js';

const SHOW_TIME_BASE_PRICE = 100;
const EPIC_BASE_PRICE = 500;
const BIG_TIME_BASE_PRICE = 1000;
const TEAM_BUDGET = 10000;
const TEAM_COUNT = 5;
const MIN_SQUAD_SIZE = 9;
const MAX_SQUAD_SIZE = 10;
const BIG_TIME_PER_TEAM = 2;
const EPIC_PER_TEAM = 3;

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
    const defaults = ['Team A', 'Team B', 'Team C', 'Team D', 'Team E'];
    const currentTeams = await teamRepo.find({ order: { id: 'ASC' } });
    for (let i = currentTeams.length; i < TEAM_COUNT; i++) {
      await teamRepo.save(teamRepo.create({ teamName: defaults[i], budget: TEAM_BUDGET, squadLimit: MAX_SQUAD_SIZE }));
    }
    const allTeams = await teamRepo.find({ order: { id: 'ASC' } });
    if (allTeams.length !== TEAM_COUNT) throw new ConflictException('Auction must be configured with exactly five teams.');
    for (const team of allTeams) { team.budget = TEAM_BUDGET; team.squadLimit = MAX_SQUAD_SIZE; await teamRepo.save(team); }
    let state = await manager.getRepository(BidAuctionState).findOne({ where: { id: 1 } });
    if (!state) state = await manager.getRepository(BidAuctionState).save({
      id: 1, auctionStarted: false, auctionEnded: false, currentPlayerId: null, currentBid: SHOW_TIME_BASE_PRICE, leadingTeamId: null,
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
      settings: { basePrice: SHOW_TIME_BASE_PRICE, showTimeBasePrice: SHOW_TIME_BASE_PRICE, epicBasePrice: EPIC_BASE_PRICE, bigTimeBasePrice: BIG_TIME_BASE_PRICE, budget: TEAM_BUDGET, minSquadSize: MIN_SQUAD_SIZE, maxSquadSize: MAX_SQUAD_SIZE, bigTimePerTeam: BIG_TIME_PER_TEAM, epicPerTeam: EPIC_PER_TEAM, totalPlayers: 48, bidIncrements: [50, 100] },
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

  async savePool(bigTimePlayerIds: string[], epicPlayerIds: string[], showTimePlayerIds: string[], captains: { playerId: string; teamId: number }[]) {
    const lists = [bigTimePlayerIds, epicPlayerIds, showTimePlayerIds];
    if (!lists.every(Array.isArray) || lists.some(x => x.some(id => typeof id !== 'string' || !id.trim())) || lists.some(x => new Set(x).size !== x.length) || lists.some((x,i) => x.some(id => lists.some((y,j) => i !== j && y.includes(id))))) throw new BadRequestException('Player categories must contain valid, unique player IDs.');
    if (!Array.isArray(captains) || captains.some(x => !x || typeof x.playerId !== 'string' || !x.playerId.trim() || !Number.isInteger(Number(x.teamId))) || new Set(captains.map(x => x.playerId)).size !== captains.length || new Set(captains.map(x => Number(x.teamId))).size !== captains.length) throw new BadRequestException('Captain assignments must use unique players and one captain per selected team.');
    const ids = [...bigTimePlayerIds, ...epicPlayerIds, ...showTimePlayerIds, ...captains.map(x => x.playerId)]; if (new Set(ids).size !== ids.length) throw new BadRequestException('A player can only belong to one category or be one team captain.');
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager); if (state.auctionStarted) throw new ConflictException('Pool is locked after auction starts.');
      const teams = await manager.getRepository(BidAuctionTeam).find(); if (captains.some(c => !teams.some(t => t.id === Number(c.teamId)))) throw new BadRequestException('Captain assignment must use a valid team.');
      const found = ids.length ? await manager.getRepository(Player).find({select:{playerId:true},where:ids.map(playerId=>({playerId}))}) : []; if(found.length!==ids.length) throw new BadRequestException('One or more selected player IDs are not in the directory.');
      const repo=manager.getRepository(BidAuctionPlayer); const old=await repo.find(); if(old.some(p=>p.status==='SOLD' && p.purchasePrice!==0 && !ids.includes(p.playerId))) throw new BadRequestException('Cannot remove a player already sold.');
      const removableIds = old.filter(p=>p.status!=='SOLD' || p.purchasePrice===0).map(p=>p.id);
      if (removableIds.length > 0) await repo.delete(removableIds);
      const cat=new Map<string,string>(); bigTimePlayerIds.forEach(id=>cat.set(id,'BIG_TIME')); epicPlayerIds.forEach(id=>cat.set(id,'EPIC')); showTimePlayerIds.forEach(id=>cat.set(id,'SHOW_TIME')); const captainTeam=new Map(captains.map(c=>[c.playerId,Number(c.teamId)]));
      const rows=ids.filter(id=>!old.some(p=>p.playerId===id && p.status==='SOLD' && p.purchasePrice!==0)).map(playerId=>repo.create({playerId,category:captainTeam.has(playerId)?'CAPTAIN':cat.get(playerId)!,status:captainTeam.has(playerId)?'SOLD':'AVAILABLE',purchasePrice:captainTeam.has(playerId)?0:null,teamId:captainTeam.get(playerId)??null,auctionOrder:captainTeam.has(playerId)?0:null})); await repo.save(rows);
      return {success:true,message:'Auction player list saved.',total:ids.length,bigTime:bigTimePlayerIds.length,epic:epicPlayerIds.length,showTime:showTimePlayerIds.length,captains:captains.length};
    });
  }

  async pickRandom(category?: 'BIG_TIME' | 'EPIC' | 'SHOW_TIME') {
    return this.dataSource.transaction(async manager => {
      const state = await this.ensureSetup(manager);
      if (state.auctionEnded) throw new ConflictException('The auction has ended.');
      if (state.currentPlayerId) throw new ConflictException('Finish the current player auction first.');
      const repo = manager.getRepository(BidAuctionPlayer);
      const configuredPool = await repo.find();
      if (configuredPool.length !== 48 || configuredPool.filter(p => p.category === 'BIG_TIME').length !== 10 || configuredPool.filter(p => p.category === 'EPIC').length !== 15 || configuredPool.filter(p => p.category === 'SHOW_TIME').length !== 18 || configuredPool.filter(p => p.category === 'CAPTAIN').length !== 5) throw new BadRequestException('Complete the auction pool first: 10 Big Time, 15 Epic, 18 Show Time and five captains are required.');
      if (category && !['BIG_TIME', 'EPIC', 'SHOW_TIME'].includes(category)) throw new BadRequestException('Auction category must be BIG_TIME, EPIC or SHOW_TIME.');
      const available = await repo.find({ where: [{ status: 'AVAILABLE', ...(category ? { category } : {}) }, { status: 'UNSOLD', ...(category ? { category } : {}) }] });
      if (!available.length) throw new NotFoundException('No available or unsold players remain in the auction pool.');
      const picked = available[Math.floor(Math.random() * available.length)];
      picked.status = 'SELECTED';
      await repo.save(picked);
      state.currentPlayerId = picked.playerId;
      state.currentBid = picked.category === 'BIG_TIME' ? BIG_TIME_BASE_PRICE : picked.category === 'EPIC' ? EPIC_BASE_PRICE : SHOW_TIME_BASE_PRICE;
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
      if (signed.length >= MAX_SQUAD_SIZE) throw new BadRequestException(team.teamName + ' has already filled its 10-player squad.');
      if (player.category === 'BIG_TIME' && signed.filter(p => p.category === 'BIG_TIME').length >= BIG_TIME_PER_TEAM) throw new BadRequestException(team.teamName + ' already has two Big Time players.');
      if (player.category === 'EPIC' && signed.filter(p => p.category === 'EPIC').length >= EPIC_PER_TEAM) throw new BadRequestException(team.teamName + ' already has three Epic players.');
      const spent = signed.reduce((sum, p) => sum + (p.purchasePrice || 0), 0);
      const nextBid = state.currentBid + increment;
      const reserve = (MAX_SQUAD_SIZE - signed.length - 1) * SHOW_TIME_BASE_PRICE;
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
      if (signed.length >= MAX_SQUAD_SIZE) throw new BadRequestException(team.teamName + ' has no empty squad slots.');
      if (player.category === 'BIG_TIME' && signed.filter(p => p.category === 'BIG_TIME').length >= BIG_TIME_PER_TEAM) throw new BadRequestException(team.teamName + ' already has two Big Time players.');
      const reserve = (MAX_SQUAD_SIZE - signed.length - 1) * SHOW_TIME_BASE_PRICE;
      if (state.currentBid > team.budget - spent - reserve) throw new BadRequestException(team.teamName + ' cannot afford this player and still complete its squad.');
      player.status = 'SOLD';
      player.teamId = teamId;
      player.purchasePrice = state.currentBid;
      player.auctionOrder = (await poolRepo.count({ where: { status: 'SOLD' } })) + 1;
      await poolRepo.save(player);
      state.currentPlayerId = null;
      state.currentBid = SHOW_TIME_BASE_PRICE;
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
      state.currentBid = SHOW_TIME_BASE_PRICE;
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
      state.currentBid = SHOW_TIME_BASE_PRICE;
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
    const bigTimeCounts = teams.map(team => sold.filter(player => player.teamId === team.id && player.category === 'BIG_TIME').length);
    const epicCounts = teams.map(team => sold.filter(player => player.teamId === team.id && player.category === 'EPIC').length);
    if (counts.length !== TEAM_COUNT || counts.some(count => count < MIN_SQUAD_SIZE || count > MAX_SQUAD_SIZE) || bigTimeCounts.some(count => count !== BIG_TIME_PER_TEAM) || epicCounts.some(count => count !== EPIC_PER_TEAM) || sold.length !== 48) throw new BadRequestException('Finish with 48 players sold, 9–10 players per team, and exactly two Big Time and three Epic players per team.');
    if (state.currentPlayerId) throw new ConflictException('Finish or mark the current player unsold first.');
    state.auctionEnded = true;
    state.updatedAt = new Date();
    await this.states.save(state);
    return { success: true, message: 'Auction completed. All five squads have 9–10 players and exactly two Big Time and three Epic each.' };
  }
}
