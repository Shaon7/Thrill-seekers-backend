import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('bid_auction_state')
export class BidAuctionState {
  @PrimaryColumn({ type: 'smallint', default: 1 })
  id: number;

  @Column({ name: 'auction_started', type: 'boolean', default: false })
  auctionStarted: boolean;

  @Column({ name: 'auction_ended', type: 'boolean', default: false })
  auctionEnded: boolean;

  @Column({ name: 'current_player_id', type: 'varchar', length: 50, nullable: true })
  currentPlayerId: string | null;

  @Column({ name: 'current_bid', type: 'integer', default: 100 })
  currentBid: number;

  @Column({ name: 'leading_team_id', type: 'integer', nullable: true })
  leadingTeamId: number | null;

  @Column({ name: 'updated_at', type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  updatedAt: Date;
}
