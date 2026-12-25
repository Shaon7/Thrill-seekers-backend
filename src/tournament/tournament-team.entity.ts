import { Column, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('tournament_team')
export class TournamentTeam {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true, length: 80 })
  teamName: string;

  @Column({ unique: true, length: 80 })
  slug: string;

  @Column({ length: 255, default: '' })
  logoPath: string;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  roster: string[];

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
