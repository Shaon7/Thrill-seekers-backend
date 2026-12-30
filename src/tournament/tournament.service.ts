import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TournamentTeam } from './tournament-team.entity.js';
import { TournamentFixture, TournamentGame } from './tournament-fixture.entity.js';

const DEFAULT_TEAMS = [
  { teamName: 'INFERNO VII', slug: 'inferno-vii', logoPath: '/team-logos/inferno-vii.png' },
  { teamName: 'Deadly Sins', slug: 'deadly-sins', logoPath: '/team-logos/deadly-sins.png' },
  { teamName: 'Undisputed ultras', slug: 'undisputed-ultras', logoPath: '/team-logos/undisputed-ultras.png' },
  { teamName: 'Tarek Tia FC', slug: 'tarek-tia-fc', logoPath: '/team-logos/tarek-tia-fc.png' },
  { teamName: "President's Parameters", slug: 'presidents-parameters', logoPath: '/team-logos/presidents-parameters.png' },
];

@Injectable()
export class TournamentService {
  constructor(
    @InjectRepository(TournamentTeam) private readonly teams: Repository<TournamentTeam>,
    @InjectRepository(TournamentFixture) private readonly fixtures: Repository<TournamentFixture>,
  ) {}

  async publicData() {
    const teams = await this.ensureTeams();
    const fixtures = await this.fixtures.find({ order: { fixtureNumber: 'ASC' } });
    const safeFixtures = fixtures.map(f => ({ ...f, homeSquadSubmitted: f.homeSquad.length === 7, awaySquadSubmitted: f.awaySquad.length === 7, homeSquad: f.matchmakingPublished ? f.homeSquad : [], awaySquad: f.matchmakingPublished ? f.awaySquad : [], homeSquadDetails: f.matchmakingPublished ? f.homeSquadDetails : [], awaySquadDetails: f.matchmakingPublished ? f.awaySquadDetails : [], games: f.matchmakingPublished || f.status === 'COMPLETED' ? f.games : f.games.map(g => ({ homePlayer: '', awayPlayer: '', result: 'PENDING', homeScore: null, awayScore: null })) }));
    return { teams, fixtures: safeFixtures, standings: this.calculateStandings(teams, fixtures), qualification: { places: 2, final: true } };
  }

  async adminData() {
    const teams = await this.ensureTeams();
    const fixtures = await this.fixtures.find({ order: { fixtureNumber: 'ASC' } });
    return { teams, fixtures, standings: this.calculateStandings(teams, fixtures), qualification: { places: 2, final: true } };
  }

  async ensureTeams() {
    const existing = await this.teams.find({ order: { id: 'ASC' } });
    if (existing.length === 5) return existing;
    if (existing.length > 0) return existing;
    return this.teams.save(DEFAULT_TEAMS.map(t => this.teams.create({ ...t, roster: [] })));
  }

  async createFixture(body: { homeTeamId: number; awayTeamId: number; round?: number; fixtureDate?: string | null }) {
    const teams = await this.ensureTeams();
    const homeTeamId = Number(body.homeTeamId); const awayTeamId = Number(body.awayTeamId);
    if (!homeTeamId || !awayTeamId || homeTeamId === awayTeamId) throw new BadRequestException('Select two different teams for home and away.');
    if (!teams.some(t => t.id === homeTeamId) || !teams.some(t => t.id === awayTeamId)) throw new BadRequestException('Choose teams from the tournament list.');
    const round = Number(body.round || 1);
    if (!Number.isInteger(round) || round < 1 || round > 2) throw new BadRequestException('Round must be 1 or 2.');
    const fixtureNumber = (await this.fixtures.createQueryBuilder('f').select('MAX(f.fixtureNumber)', 'max').getRawOne()).max;
    await this.fixtures.save(this.fixtures.create({ fixtureNumber: Number(fixtureNumber || 0) + 1, round, fixtureDate: body.fixtureDate || null, isFinal: false, homeTeamId, awayTeamId, games: Array.from({ length: 7 }, (): TournamentGame => ({ homePlayer: '', awayPlayer: '', result: 'PENDING', homeScore: null, awayScore: null })), manOfTheMatch: null, status: 'SCHEDULED' }));
    return this.publicData();
  }

  async generateFixtures() {
    const teams = await this.ensureTeams();
    if (teams.length !== 5) throw new BadRequestException('Tournament needs exactly five teams.');
    const existing = await this.fixtures.count();
    if (existing) throw new BadRequestException('Fixtures already exist. Use the existing schedule instead of generating duplicates.');
    const rows: Partial<TournamentFixture>[] = [];
    let fixtureNumber = 1;
    // Every pair meets once in each half: 10 fixtures per round, 20 total.
    for (let round = 1; round <= 2; round++) {
      for (let i = 0; i < teams.length; i++) {
        for (let j = i + 1; j < teams.length; j++) {
          const swap = round === 2;
          rows.push({
            fixtureNumber: fixtureNumber++,
            round,
            isFinal: false,
            homeTeamId: swap ? teams[j].id : teams[i].id,
            awayTeamId: swap ? teams[i].id : teams[j].id,
            games: Array.from({ length: 7 }, (): TournamentGame => ({ homePlayer: '', awayPlayer: '', result: 'PENDING', homeScore: null, awayScore: null })),
            manOfTheMatch: null,
            status: 'SCHEDULED',
          });
        }
      }
    }
    await this.fixtures.save(rows.map(r => this.fixtures.create(r)));
    return this.publicData();
  }

  async updateTeam(id: number, body: { teamName?: string; logoPath?: string; roster?: string[] }) {
    const team = await this.teams.findOne({ where: { id } });
    if (!team) throw new NotFoundException('Tournament team not found.');
    if (body.teamName !== undefined) {
      const name = String(body.teamName).trim();
      if (!name || name.length > 80) throw new BadRequestException('Team name must be 1–80 characters.');
      team.teamName = name;
    }
    if (body.logoPath !== undefined) team.logoPath = String(body.logoPath).trim();
    if (body.roster !== undefined) {
      if (!Array.isArray(body.roster) || body.roster.length > 10 || body.roster.some(x => typeof x !== 'string' || !x.trim())) {
        throw new BadRequestException('Roster must contain up to 10 non-empty player names/IDs.');
      }
      const roster = body.roster.map(x => x.trim());
      if (new Set(roster).size !== roster.length) throw new BadRequestException('Roster players must be unique within a team.');
      team.roster = roster;
    }
    return this.teams.save(team);
  }

  async startMatch(id: number) {
    const fixture = await this.fixtures.findOne({ where: { id } });
    if (!fixture) throw new NotFoundException('Tournament fixture not found.');
    if (fixture.status === 'COMPLETED') throw new BadRequestException('Completed fixtures cannot be reopened for squad submission.');
    fixture.matchOpen = true;
    await this.fixtures.save(fixture);
    return this.publicData();
  }

  async submitSquad(id: number, body: { teamId: number; players: { player: string; category: string; deadline: string }[] }) {
    const fixture = await this.fixtures.findOne({ where: { id } });
    if (!fixture) throw new NotFoundException('Tournament fixture not found.');
    if (!fixture.matchOpen || fixture.status === 'COMPLETED') throw new BadRequestException('This match is not open for squad submission.');
    if (!Array.isArray(body.players) || body.players.length !== 7) throw new BadRequestException('Submit exactly seven squad slots.');
    const allowedCategories = ['Big Time', 'Epic', 'Showtime', 'Captain'];
    const players = body.players.map((entry, index) => {
      if (!entry || typeof entry.player !== 'string' || !entry.player.trim() || !allowedCategories.includes(entry.category) || entry.deadline !== (index < 3 ? '11:00 PM' : '1:10 AM')) {
        throw new BadRequestException('Each slot needs a roster player, category, and correct deadline group.');
      }
      return { player: entry.player.trim(), category: entry.category, deadline: entry.deadline };
    });
    if (new Set(players.map(p => p.player.toLowerCase())).size !== 7) throw new BadRequestException('Squad names must be unique.');
    const teamId = Number(body.teamId);
    if (fixture.matchmakingSaved || fixture.matchmakingPublished) throw new BadRequestException('Squad submissions are closed after matchmaking is saved.');
    const team = await this.teams.findOne({ where: { id: teamId } });
    if (!team || ![fixture.homeTeamId, fixture.awayTeamId].includes(teamId)) throw new BadRequestException('Select one of the two teams in this fixture.');
    if (players.some(p => !team.roster?.includes(p.player))) throw new BadRequestException('Select players only from your team official roster.');
    if (teamId === fixture.homeTeamId) { fixture.homeSquad = players.map(p => p.player); fixture.homeSquadDetails = players; }
    else { fixture.awaySquad = players.map(p => p.player); fixture.awaySquadDetails = players; }
    await this.fixtures.save(fixture);
    return this.publicData();
  }

  async updateSchedule(id: number, body: { fixtureDate?: string | null }) {
    const fixture = await this.fixtures.findOne({ where: { id } });
    if (!fixture) throw new NotFoundException('Tournament fixture not found.');
    if (body.fixtureDate !== undefined) fixture.fixtureDate = body.fixtureDate || null;
    await this.fixtures.save(fixture);
    return this.adminData();
  }

  async saveMatchmaking(id: number, body: { games: TournamentGame[] }) {
    const fixture = await this.fixtures.findOne({ where: { id } });
    if (!fixture) throw new NotFoundException('Tournament fixture not found.');
    if (!fixture.matchOpen || fixture.status === 'COMPLETED') throw new BadRequestException('Start this fixture before creating matchmaking.');
    if (!Array.isArray(body.games) || body.games.length !== 7) throw new BadRequestException('Create exactly seven player matchups.');
    const homeTeam = await this.teams.findOne({ where: { id: fixture.homeTeamId } });
    const awayTeam = await this.teams.findOne({ where: { id: fixture.awayTeamId } });
    const games = body.games.map((g, index) => {
      if (!g || typeof g.homePlayer !== 'string' || typeof g.awayPlayer !== 'string') throw new BadRequestException('Choose both players in matchup ' + (index + 1) + '.');
      if (!homeTeam?.roster?.includes(g.homePlayer) || !awayTeam?.roster?.includes(g.awayPlayer)) throw new BadRequestException('Matchup players must be selected from the official tournament rosters.');
      return { homePlayer: g.homePlayer.trim(), awayPlayer: g.awayPlayer.trim(), result: 'PENDING' as const, homeScore: null, awayScore: null };
    });
    if (new Set(games.map(g => g.homePlayer.toLowerCase())).size !== 7 || new Set(games.map(g => g.awayPlayer.toLowerCase())).size !== 7) throw new BadRequestException('Each submitted player must be used exactly once in the seven matchups.');
    fixture.games = games;
    fixture.matchmakingSaved = true;
    fixture.matchmakingPublished = false;
    await this.fixtures.save(fixture);
    return this.adminData();
  }

  async kickoff(id: number) {
    const fixture = await this.fixtures.findOne({ where: { id } });
    if (!fixture) throw new NotFoundException('Tournament fixture not found.');
    if (!fixture.matchmakingSaved || fixture.games.length !== 7) throw new BadRequestException('Save all seven matchups before kickoff.');
    fixture.matchmakingPublished = true;
    await this.fixtures.save(fixture);
    return this.adminData();
  }

  async updateFixture(id: number, body: { games: any[]; manOfTheMatch?: string | null; fixtureDate?: string | null }) {
    const fixture = await this.fixtures.findOne({ where: { id } });
    if (!fixture) throw new NotFoundException('Tournament fixture not found.');
    if (!fixture.matchmakingPublished) throw new BadRequestException('Kickoff must publish the matchmaking before results can be submitted.');
    if (!Array.isArray(body.games) || body.games.length !== 7) throw new BadRequestException('Send the seven fixture rows; only completed rows need scores.');

    const games = body.games.map((g, index) => {
      if (!g || typeof g.homePlayer !== 'string' || typeof g.awayPlayer !== 'string' || !['HOME_WIN', 'AWAY_WIN', 'DRAW', 'PENDING'].includes(g.result)) {
        throw new BadRequestException(`Invalid individual match at position ${index + 1}.`);
      }
      const homeScore = g.homeScore === null || g.homeScore === undefined || g.homeScore === '' ? null : Number(g.homeScore);
      const awayScore = g.awayScore === null || g.awayScore === undefined || g.awayScore === '' ? null : Number(g.awayScore);
      if ((homeScore !== null && (!Number.isInteger(homeScore) || homeScore < 0)) || (awayScore !== null && (!Number.isInteger(awayScore) || awayScore < 0))) throw new BadRequestException('Individual scores must be non-negative whole numbers.');
      if (g.result === 'PENDING') {
        if (homeScore !== null || awayScore !== null) throw new BadRequestException('Enter both scores to save an individual result.');
        return fixture.games[index] || { homePlayer: g.homePlayer.trim(), awayPlayer: g.awayPlayer.trim(), result: 'PENDING' as const, homeScore: null, awayScore: null };
      }
      if (!g.homePlayer.trim() || !g.awayPlayer.trim() || homeScore === null || awayScore === null) throw new BadRequestException('Completed game rows need both players and both scores.');
      const expected = homeScore > awayScore ? 'HOME_WIN' : homeScore < awayScore ? 'AWAY_WIN' : 'DRAW';
      if (g.result !== expected) throw new BadRequestException('Result must match the entered scores in game ' + (index + 1) + '.');
      return { homePlayer: g.homePlayer.trim(), awayPlayer: g.awayPlayer.trim(), result: g.result, homeScore, awayScore };
    });

    const homeTeam = await this.teams.findOne({ where: { id: fixture.homeTeamId } });
    const awayTeam = await this.teams.findOne({ where: { id: fixture.awayTeamId } });
    if (games.some(g => g.result !== 'PENDING' && (!homeTeam?.roster?.includes(g.homePlayer) || !awayTeam?.roster?.includes(g.awayPlayer)))) {
      throw new BadRequestException('Result players must be selected from the official tournament rosters.');
    }
    const players = games.flatMap(g => g.result !== 'PENDING' ? [g.homePlayer, g.awayPlayer] : []).filter(Boolean);
    const motm = String(body.manOfTheMatch || fixture.manOfTheMatch || '').trim();
    if (motm && !players.includes(motm)) throw new BadRequestException('Man of the Match must be selected from players in saved result rows.');

    fixture.games = games;
    fixture.manOfTheMatch = motm || null;
    if (body.fixtureDate !== undefined) fixture.fixtureDate = body.fixtureDate || null;
    const allSevenSaved = games.every(g => g.result !== 'PENDING');
    fixture.status = allSevenSaved ? 'COMPLETED' : 'SCHEDULED';
    fixture.matchOpen = !allSevenSaved;
    await this.fixtures.save(fixture);
    return this.publicData();
  }

  async addFinal(homeTeamId: number, awayTeamId: number) {
    if (homeTeamId === awayTeamId) throw new BadRequestException('Finalists must be two different teams.');
    const teams = await this.ensureTeams();
    if (!teams.some(t => t.id === homeTeamId) || !teams.some(t => t.id === awayTeamId)) throw new BadRequestException('Both finalists must be tournament teams.');
    const leagueFixtures = await this.fixtures.find({ where: { isFinal: false } });
    if (leagueFixtures.length !== 20 || leagueFixtures.some(f => f.status !== 'COMPLETED')) throw new BadRequestException('Complete all 20 league fixtures before creating the Final.');
    const standings = this.calculateStandings(teams, leagueFixtures);
    const qualified = standings.slice(0, 2).map(row => row.team.id);
    if (!qualified.includes(homeTeamId) || !qualified.includes(awayTeamId)) throw new BadRequestException('Only the top two teams in the completed league table qualify for the Final.');
    const existing = await this.fixtures.findOne({ where: { isFinal: true } });
    if (existing) throw new BadRequestException('Final fixture already exists.');
    await this.fixtures.save(this.fixtures.create({
      fixtureNumber: 21, round: 3, isFinal: true, homeTeamId, awayTeamId,
      games: Array.from({ length: 7 }, (): TournamentGame => ({ homePlayer: '', awayPlayer: '', result: 'PENDING', homeScore: null, awayScore: null })),
      manOfTheMatch: null, status: 'SCHEDULED',
    }));
    return this.publicData();
  }

  calculateStandings(teams: TournamentTeam[], fixtures: TournamentFixture[]) {
    const table = teams.map(team => ({ team, played: 0, wins: 0, draws: 0, losses: 0, points: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0 }));
    const byId = new Map(table.map(row => [row.team.id, row]));
    fixtures.filter(f => !f.isFinal && f.status === 'COMPLETED').forEach(f => {
      const home = byId.get(f.homeTeamId); const away = byId.get(f.awayTeamId); if (!home || !away) return;
      const hw = f.games.filter(g => g.result === 'HOME_WIN').length; const aw = f.games.filter(g => g.result === 'AWAY_WIN').length;
      home.played++; away.played++; home.goalsFor += hw; home.goalsAgainst += aw; away.goalsFor += aw; away.goalsAgainst += hw;
      if (hw > aw) { home.wins++; away.losses++; home.points += 3; }
      else if (aw > hw) { away.wins++; home.losses++; away.points += 3; }
      else { home.draws++; away.draws++; home.points++; away.points++; }
    });
    table.forEach(row => row.goalDifference = row.goalsFor - row.goalsAgainst);
    return table.sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.goalsAgainst - b.goalsAgainst || a.team.teamName.localeCompare(b.team.teamName));
  }
}
