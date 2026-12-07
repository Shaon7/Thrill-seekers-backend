import {
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  Column,
} from 'typeorm';

@Entity('league_registrations')
@Unique('UQ_league_registration_player', ['playerId'])
export class LeagueRegistration {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'player_id', type: 'varchar', length: 50 })
  playerId: string;

  @CreateDateColumn({ name: 'registered_at', type: 'timestamp' })
  registeredAt: Date;
}
