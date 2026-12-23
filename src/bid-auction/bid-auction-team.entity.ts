import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('bid_auction_teams')
export class BidAuctionTeam {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'team_name', type: 'varchar', length: 80 })
  teamName: string;

  @Column({ type: 'integer', default: 5000 })
  budget: number;

  @Column({ name: 'squad_limit', type: 'smallint', default: 7 })
  squadLimit: number;
}
