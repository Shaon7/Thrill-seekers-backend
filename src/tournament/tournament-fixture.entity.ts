import { Column, Entity, ManyToOne, JoinColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { TournamentTeam } from './tournament-team.entity.js';

export type TournamentGameResult = 'HOME_WIN' | 'AWAY_WIN' | 'DRAW' | 'PENDING';
export interface TournamentGame { homePlayer: string; awayPlayer: string; result: TournamentGameResult; homeScore?: number | null; awayScore?: number | null; }

@Entity('tournament_fixture')
export class TournamentFixture {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  fixtureNumber: number;

  @Column({ type: 'int' })
  round: number;

  @Column({ type: 'date', nullable: true })
  fixtureDate: string | null;

  @Column({ default: false })
  isFinal: boolean;

  @ManyToOne(() => TournamentTeam, { eager: true })
  @JoinColumn({ name: 'homeTeamId' })
  homeTeam: TournamentTeam;

  @Column()
  homeTeamId: number;

  @ManyToOne(() => TournamentTeam, { eager: true })
  @JoinColumn({ name: 'awayTeamId' })
  awayTeam: TournamentTeam;

  @Column()
  awayTeamId: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  games: TournamentGame[];

  @Column({ type: 'varchar', length: 120, nullable: true })
  manOfTheMatch: string | null;

  @Column({ type: 'varchar', length: 20, default: 'SCHEDULED' })
  status: 'SCHEDULED' | 'COMPLETED';

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
